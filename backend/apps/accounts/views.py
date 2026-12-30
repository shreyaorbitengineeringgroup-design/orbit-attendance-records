from django.contrib.auth import get_user_model
from rest_framework import generics, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .models import AuditLog, log_audit
from .permissions import IsAdminRole, IsHROrAdmin
from .serializers import AuditLogSerializer, CustomTokenObtainPairSerializer, UserSerializer

User = get_user_model()


class LoginView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


class MeView(generics.RetrieveAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all().order_by('username')
    serializer_class = UserSerializer
    permission_classes = [IsAdminRole]
    search_fields = ['username', 'email', 'first_name', 'last_name']
    filterset_fields = ['role', 'is_active']

    def perform_create(self, serializer):
        user = serializer.save()
        log_audit(
            self.request.user, 'CREATE', 'User', user.id,
            f"Created user {user.username} with role {user.role}",
            request=self.request,
        )

    def perform_update(self, serializer):
        user = serializer.save()
        log_audit(
            self.request.user, 'UPDATE', 'User', user.id,
            f"Updated user {user.username} (role={user.role}, active={user.is_active})",
            request=self.request,
        )


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related('user').all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsHROrAdmin]
    filterset_fields = ['action', 'entity_type', 'user']
    search_fields = ['summary', 'entity_type', 'entity_id', 'user__username']
