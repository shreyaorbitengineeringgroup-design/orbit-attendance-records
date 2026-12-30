from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import BiometricDeviceViewSet, RawPunchLogViewSet, UnmappedPunchViewSet

router = DefaultRouter()
router.register(r'punch-logs', RawPunchLogViewSet, basename='punch-logs')
router.register(r'unmapped', UnmappedPunchViewSet, basename='unmapped-punches')
router.register(r'', BiometricDeviceViewSet, basename='devices')

urlpatterns = [
    path('', include(router.urls)),
]
