from datetime import timedelta

from django.utils import timezone

from apps.chat import realtime
from apps.chat.models import PresenceConnection
from apps.workspaces.models import Membership

ONLINE, AWAY = "online", "away"
TTL = timedelta(seconds=75)


def _expiry_threshold():
    return timezone.now() - TTL


def _alive():
    return PresenceConnection.objects.filter(last_seen_at__gte=_expiry_threshold())


def online_user_ids(user_ids):
    return set(_alive().filter(user_id__in=user_ids).values_list("user_id", flat=True))


def statuses_for(user_ids):
    online = online_user_ids(user_ids)
    return {user_id: ONLINE if user_id in online else AWAY for user_id in user_ids}


def is_online(user_id):
    return _alive().filter(user_id=user_id).exists()


def _announce(user_id, status):
    workspace_ids = Membership.objects.filter(user_id=user_id).values_list("workspace_id", flat=True)
    realtime.broadcast_presence_changed(user_id, status, workspace_ids)


def _announce_if_away(user_ids):
    for user_id in user_ids:
        if not is_online(user_id):
            _announce(user_id, AWAY)


def _prune_stale():
    stale = PresenceConnection.objects.filter(last_seen_at__lt=_expiry_threshold())
    user_ids = set(stale.values_list("user_id", flat=True))
    stale.delete()
    _announce_if_away(user_ids)


def connect(user_id, channel_name):
    _prune_stale()
    was_online = is_online(user_id)
    PresenceConnection.objects.update_or_create(
        channel_name=channel_name, defaults={"user_id": user_id, "last_seen_at": timezone.now()}
    )
    if not was_online:
        _announce(user_id, ONLINE)


def heartbeat(user_id, channel_name):
    _prune_stale()
    refreshed = PresenceConnection.objects.filter(channel_name=channel_name).update(last_seen_at=timezone.now())
    if not refreshed:
        connect(user_id, channel_name)


def disconnect(user_id, channel_name):
    PresenceConnection.objects.filter(channel_name=channel_name).delete()
    _announce_if_away([user_id])
