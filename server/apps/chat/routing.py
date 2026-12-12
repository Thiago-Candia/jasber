from django.urls import path

from apps.chat.consumers import ChannelConsumer, DirectMessageConsumer, WorkspaceConsumer

websocket_urlpatterns = [
    path("ws/channels/<int:channel_id>/", ChannelConsumer.as_asgi()),
    path("ws/workspaces/<int:workspace_id>/", WorkspaceConsumer.as_asgi()),
    path("ws/workspaces/<int:workspace_id>/direct_messages/<int:user_id>/", DirectMessageConsumer.as_asgi()),
]
