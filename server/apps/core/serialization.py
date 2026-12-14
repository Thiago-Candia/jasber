from datetime import UTC

from django.utils.datastructures import MultiValueDict


def iso8601(value):
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def file_url(field_file):
    return field_file.url if field_file else None


def serialize_user(user):
    return {"id": user.id, "name": user.name, "email": user.email, "avatar_url": file_url(user.avatar)}


def serialize_member(membership):
    return {**serialize_user(membership.user), "role": membership.role, "membership_id": membership.id}


def serialize_workspace(workspace):
    return {
        "id": workspace.id,
        "name": workspace.name,
        "image_url": file_url(workspace.image),
        "owner_id": workspace.owner_id,
        "members": [serialize_user(member) for member in workspace.members.all()],
    }


def serialize_presence(user_id, status):
    return {"user_id": user_id, "status": status}


def serialize_channel(channel):
    return {"id": channel.id, "name": channel.name, "kind": channel.kind, "workspace_id": channel.workspace_id}


def serialize_attachment(attachment):
    return {
        "id": attachment.id,
        "filename": attachment.filename,
        "content_type": attachment.content_type,
        "byte_size": attachment.byte_size,
        "url": f"/api/v1/attachments/{attachment.id}",
    }


def serialize_reactions(reactions):
    grouped = {}
    for reaction in reactions:
        grouped.setdefault(reaction.emoji, []).append(reaction.user_id)
    return [{"emoji": emoji, "user_ids": user_ids} for emoji, user_ids in grouped.items()]


def serialize_message(message):
    return {
        "id": message.id,
        "body": message.body,
        "created_at": iso8601(message.created_at),
        "sender": serialize_user(message.user),
        "attachments": [serialize_attachment(a) for a in message.attachments.all()],
        "reactions": serialize_reactions(message.reactions.all()),
    }


def uploaded_files(request, key):
    data = request.data
    if isinstance(data, MultiValueDict):
        return [f for f in data.getlist(key) if hasattr(f, "read")]
    return []
