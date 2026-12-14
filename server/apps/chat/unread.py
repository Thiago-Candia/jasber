from django.db.models import Count, IntegerField, Max, OuterRef, Subquery, Value
from django.db.models.functions import Coalesce

from apps.chat import realtime
from apps.chat.models import Channel, ChannelMembership, Message, ReadState


def conversation_key(channel, user_id, direct_member_ids=None):
    if not channel.is_direct:
        return f"channel:{channel.id}"
    if direct_member_ids is None:
        direct_member_ids = list(channel.channel_memberships.values_list("user_id", flat=True))
    others = [member_id for member_id in direct_member_ids if member_id != user_id]
    return f"dm:{others[0] if others else user_id}"


def _entry(channel, user_id, last_read_message_id, unread_count, direct_member_ids=None):
    return {
        "conversation": conversation_key(channel, user_id, direct_member_ids),
        "channel_id": channel.id,
        "unread_count": unread_count,
        "last_read_message_id": last_read_message_id,
    }


def _last_read(user_id, channel_id):
    state = ReadState.objects.filter(user_id=user_id, channel_id=channel_id).first()
    return state.last_read_message_id if state else 0


def _unread_count(user_id, channel_id, last_read_message_id):
    return Message.objects.filter(channel_id=channel_id, id__gt=last_read_message_id).exclude(user_id=user_id).count()


def entry_for(user_id, channel):
    last_read = _last_read(user_id, channel.id)
    return _entry(channel, user_id, last_read, _unread_count(user_id, channel.id, last_read))


def summary(user, workspace):
    last_read = ReadState.objects.filter(user=user, channel=OuterRef("pk")).values("last_read_message_id")[:1]
    unread = (
        Message.objects.filter(channel=OuterRef("pk"), id__gt=OuterRef("last_read"))
        .exclude(user=user)
        .order_by()
        .values("channel")
        .annotate(total=Count("id"))
        .values("total")
    )
    channels = list(
        Channel.objects.accessible_by(user)
        .filter(workspace=workspace)
        .annotate(last_read=Coalesce(Subquery(last_read), Value(0), output_field=IntegerField()))
        .annotate(unread=Coalesce(Subquery(unread), Value(0), output_field=IntegerField()))
    )
    direct_members = {}
    for channel_id, member_id in ChannelMembership.objects.filter(
        channel__in=[channel for channel in channels if channel.is_direct]
    ).values_list("channel_id", "user_id"):
        direct_members.setdefault(channel_id, []).append(member_id)
    return [
        _entry(channel, user.id, channel.last_read, channel.unread, direct_members.get(channel.id, []))
        for channel in channels
    ]


def mark_read(user, channel, message_id=None):
    latest = channel.messages.aggregate(latest=Max("id"))["latest"] or 0
    target = latest if message_id is None else min(message_id, latest)
    state, _ = ReadState.objects.get_or_create(user=user, channel=channel)
    if target > state.last_read_message_id:
        ReadState.objects.filter(pk=state.pk, last_read_message_id__lt=target).update(last_read_message_id=target)
    entry = entry_for(user.id, channel)
    realtime.broadcast_unread_changed([(user.id, entry)], channel.workspace_id)
    return entry


def recipient_ids(channel):
    if channel.kind == Channel.PUBLIC:
        return list(channel.workspace.memberships.values_list("user_id", flat=True))
    return list(channel.channel_memberships.values_list("user_id", flat=True))


def notify_recipients(channel, exclude_user_id=None):
    updates = [
        (user_id, entry_for(user_id, channel)) for user_id in recipient_ids(channel) if user_id != exclude_user_id
    ]
    realtime.broadcast_unread_changed(updates, channel.workspace_id)
