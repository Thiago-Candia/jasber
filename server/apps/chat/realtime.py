import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

logger = logging.getLogger(__name__)


def group_name(channel_id):
    return f"channel_{channel_id}"


def user_group_name(user_id):
    return f"user_{user_id}"


def workspace_group_name(workspace_id):
    return f"workspace_{workspace_id}"


def workspace_user_group_name(workspace_id, user_id):
    return f"workspace_{workspace_id}_user_{user_id}"


def _send(group, event):
    layer = get_channel_layer()
    if layer is None:
        return
    try:
        async_to_sync(layer.group_send)(group, event)
    except Exception:
        logger.exception("No se pudo difundir el evento %s", event.get("type"))


def broadcast_message_created(message_payload, channel_id):
    event = {"type": "message.created", "message": message_payload}
    transaction.on_commit(lambda: _send(group_name(channel_id), event))


def broadcast_message_notified(message_payload, channel, author_id):
    from apps.chat.models import Channel

    event = {
        "type": "message.notified",
        "channel": {"id": channel.id, "kind": channel.kind, "name": channel.name},
        "message": message_payload,
        "author_id": author_id,
    }
    workspace_id = channel.workspace_id

    if channel.kind == Channel.PUBLIC:
        transaction.on_commit(lambda: _send(workspace_group_name(workspace_id), event))
        return

    recipients = channel.channel_memberships.filter(user__memberships__workspace_id=workspace_id)

    def send_all():
        user_ids = recipients.exclude(user_id=author_id).values_list("user_id", flat=True)
        for user_id in user_ids:
            _send(workspace_user_group_name(workspace_id, user_id), event)

    transaction.on_commit(send_all)


def broadcast_message_deleted(message_id, channel_id):
    event = {"type": "message.deleted", "message_id": message_id}
    transaction.on_commit(lambda: _send(group_name(channel_id), event))


def broadcast_channel_deleted(channel_id):
    transaction.on_commit(lambda: _send(group_name(channel_id), {"type": "channel.deleted"}))


def broadcast_access_changed(user_ids):
    user_ids = list(user_ids)

    def send_all():
        for user_id in user_ids:
            _send(user_group_name(user_id), {"type": "access.changed"})

    transaction.on_commit(send_all)


def broadcast_presence_changed(user_id, status, workspace_ids):
    event = {"type": "presence.changed", "user_id": user_id, "status": status}
    workspace_ids = list(workspace_ids)

    def send_all():
        for workspace_id in workspace_ids:
            _send(workspace_group_name(workspace_id), event)

    transaction.on_commit(send_all)


def broadcast_unread_changed(updates, workspace_id):
    updates = list(updates)

    def send_all():
        for user_id, entry in updates:
            _send(workspace_user_group_name(workspace_id, user_id), {"type": "unread.changed", "unread": entry})

    transaction.on_commit(send_all)
