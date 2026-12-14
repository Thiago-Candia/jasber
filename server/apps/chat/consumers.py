import asyncio
import time
from collections import deque
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.chat import presence
from apps.chat.models import Channel
from apps.chat.realtime import group_name, user_group_name, workspace_group_name, workspace_user_group_name
from apps.core.tokens import decode, user_from_token
from apps.workspaces.models import Workspace

CLOSE_UNAUTHORIZED = 4401
CLOSE_NOT_FOUND = 4404
TYPING = "typing"
TYPING_REFRESH_INTERVAL = 2
TYPING_WINDOW = 10
TYPING_MAX_PER_WINDOW = 10


@database_sync_to_async
def _user_for(token):
    return user_from_token(token)


@database_sync_to_async
def _can_access(user, channel_id):
    return Channel.objects.accessible_by(user).filter(pk=channel_id).exists()


@database_sync_to_async
def _is_member(user, workspace_id):
    return Workspace.objects.filter(pk=workspace_id, memberships__user=user).exists()


@database_sync_to_async
def _direct_channel_id(user, workspace_id, other_user_id):
    workspace = Workspace.objects.filter(pk=workspace_id, memberships__user=user).first()
    other_user = workspace and workspace.members.filter(pk=other_user_id).first()
    if not other_user:
        return None
    return Channel.direct_between(workspace, user, other_user).id


class RealtimeConsumer(AsyncJsonWebsocketConsumer):
    groups_joined = ()
    expiry_task = None
    is_open = False

    async def authorize(self):
        raise NotImplementedError

    async def has_access(self):
        raise NotImplementedError

    async def opened(self):
        pass

    async def heartbeat(self):
        pass

    async def closed(self):
        pass

    async def connect(self):
        query = parse_qs(self.scope.get("query_string", b"").decode())
        token = (query.get("token") or [None])[0]

        self.user = await _user_for(token)
        if self.user is None:
            await self._reject(CLOSE_UNAUTHORIZED)
            return
        groups = await self.authorize()
        if groups is None:
            await self._reject(CLOSE_NOT_FOUND)
            return

        self.groups_joined = (*groups, user_group_name(self.user.id))
        for group in self.groups_joined:
            await self.channel_layer.group_add(group, self.channel_name)
        await self.accept()
        self.is_open = True
        await self.opened()

        expires_at = (decode(token) or {}).get("exp")
        if isinstance(expires_at, int):
            self.expiry_task = asyncio.create_task(self._close_when_token_expires(expires_at))

    async def _reject(self, code):
        await self.accept()
        await self.close(code=code)

    async def disconnect(self, code):
        if self.expiry_task:
            self.expiry_task.cancel()
        for group in self.groups_joined:
            await self.channel_layer.group_discard(group, self.channel_name)
        if self.is_open:
            self.is_open = False
            await self.closed()

    async def _close_when_token_expires(self, expires_at):
        await asyncio.sleep(max(0, expires_at - time.time()))
        await self.close(code=CLOSE_UNAUTHORIZED)

    async def received(self, content):
        pass

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict):
            return
        if content.get("type") == "ping":
            await self.heartbeat()
            await self.send_json({"event": "pong"})
            return
        await self.received(content)

    async def access_changed(self, event):
        if not await self.has_access():
            await self.close(code=CLOSE_NOT_FOUND)


class ChannelConsumer(RealtimeConsumer):
    channel_id = None
    is_typing = False
    typing_since = None

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.typing_broadcasts = deque()

    async def _resolve_channel_id(self):
        return int(self.scope["url_route"]["kwargs"]["channel_id"])

    async def authorize(self):
        self.channel_id = await self._resolve_channel_id()
        if self.channel_id is None or not await self.has_access():
            return None
        return (group_name(self.channel_id),)

    async def has_access(self):
        return await _can_access(self.user, self.channel_id)

    async def message_created(self, event):
        await self.send_json({"event": "message.created", "message": event["message"]})

    async def message_deleted(self, event):
        await self.send_json({"event": "message.deleted", "message_id": event["message_id"]})

    async def channel_deleted(self, event):
        await self.close(code=CLOSE_NOT_FOUND)

    async def received(self, content):
        if content.get("type") == TYPING:
            typing = content.get("typing") is True
            if self._typing_allowed(typing):
                await self._set_typing(typing)

    async def closed(self):
        if self.is_typing:
            await self._set_typing(False)

    def _typing_allowed(self, typing):
        now = time.monotonic()
        if typing == self.is_typing and (not typing or now - self.typing_since < TYPING_REFRESH_INTERVAL):
            return False
        while self.typing_broadcasts and now - self.typing_broadcasts[0] >= TYPING_WINDOW:
            self.typing_broadcasts.popleft()
        return len(self.typing_broadcasts) < TYPING_MAX_PER_WINDOW

    async def _set_typing(self, typing):
        now = time.monotonic()
        self.typing_broadcasts.append(now)
        if typing:
            self.typing_since = now
        self.is_typing = typing
        await self.channel_layer.group_send(
            group_name(self.channel_id),
            {"type": "typing.changed", "user_id": self.user.id, "name": self.user.name, "typing": typing},
        )

    async def typing_changed(self, event):
        if event["user_id"] == self.user.id:
            return
        await self.send_json(
            {"event": "typing.changed", "user_id": event["user_id"], "name": event["name"], "typing": event["typing"]}
        )


class DirectMessageConsumer(ChannelConsumer):
    async def _resolve_channel_id(self):
        kwargs = self.scope["url_route"]["kwargs"]
        return await _direct_channel_id(self.user, kwargs["workspace_id"], kwargs["user_id"])


class WorkspaceConsumer(RealtimeConsumer):
    workspace_id = None

    async def authorize(self):
        self.workspace_id = int(self.scope["url_route"]["kwargs"]["workspace_id"])
        if not await self.has_access():
            return None
        return (workspace_group_name(self.workspace_id), workspace_user_group_name(self.workspace_id, self.user.id))

    async def has_access(self):
        return await _is_member(self.user, self.workspace_id)

    async def opened(self):
        await database_sync_to_async(presence.connect)(self.user.id, self.channel_name)

    async def heartbeat(self):
        await database_sync_to_async(presence.heartbeat)(self.user.id, self.channel_name)

    async def closed(self):
        await database_sync_to_async(presence.disconnect)(self.user.id, self.channel_name)

    async def presence_changed(self, event):
        await self.send_json({"event": "presence.changed", "user_id": event["user_id"], "status": event["status"]})

    async def message_notified(self, event):
        if event["author_id"] == self.user.id:
            return
        await self.send_json({"event": "message.notified", "channel": event["channel"], "message": event["message"]})
