import asyncio
import time
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.chat.models import Channel
from apps.chat.realtime import group_name, user_group_name
from apps.core.tokens import decode, user_from_token
from apps.workspaces.models import Workspace

CLOSE_UNAUTHORIZED = 4401
CLOSE_NOT_FOUND = 4404


@database_sync_to_async
def _user_for(token):
    return user_from_token(token)


@database_sync_to_async
def _can_access(user, channel_id):
    return Channel.objects.accessible_by(user).filter(pk=channel_id).exists()


@database_sync_to_async
def _direct_channel_id(user, workspace_id, other_user_id):
    workspace = Workspace.objects.filter(pk=workspace_id, memberships__user=user).first()
    other_user = workspace and workspace.members.filter(pk=other_user_id).first()
    if not other_user:
        return None
    return Channel.direct_between(workspace, user, other_user).id


class ChannelConsumer(AsyncJsonWebsocketConsumer):
    groups_joined = ()
    expiry_task = None
    channel_id = None

    async def _resolve_channel_id(self):
        return int(self.scope["url_route"]["kwargs"]["channel_id"])

    async def connect(self):
        query = parse_qs(self.scope.get("query_string", b"").decode())
        token = (query.get("token") or [None])[0]

        self.user = await _user_for(token)
        if self.user is None:
            await self._reject(CLOSE_UNAUTHORIZED)
            return
        self.channel_id = await self._resolve_channel_id()
        if self.channel_id is None or not await _can_access(self.user, self.channel_id):
            await self._reject(CLOSE_NOT_FOUND)
            return

        self.groups_joined = (group_name(self.channel_id), user_group_name(self.user.id))
        for group in self.groups_joined:
            await self.channel_layer.group_add(group, self.channel_name)
        await self.accept()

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

    async def _close_when_token_expires(self, expires_at):
        await asyncio.sleep(max(0, expires_at - time.time()))
        await self.close(code=CLOSE_UNAUTHORIZED)

    async def receive_json(self, content, **kwargs):
        if isinstance(content, dict) and content.get("type") == "ping":
            await self.send_json({"event": "pong"})

    async def message_created(self, event):
        await self.send_json({"event": "message.created", "message": event["message"]})

    async def message_deleted(self, event):
        await self.send_json({"event": "message.deleted", "message_id": event["message_id"]})

    async def channel_deleted(self, event):
        await self.close(code=CLOSE_NOT_FOUND)

    async def access_changed(self, event):
        if not await _can_access(self.user, self.channel_id):
            await self.close(code=CLOSE_NOT_FOUND)


class DirectMessageConsumer(ChannelConsumer):
    async def _resolve_channel_id(self):
        kwargs = self.scope["url_route"]["kwargs"]
        return await _direct_channel_id(self.user, kwargs["workspace_id"], kwargs["user_id"])
