from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import LeaveRecordViewSet, LeaveTypeViewSet

router = DefaultRouter()
router.register(r'types', LeaveTypeViewSet, basename='leave-types')
router.register(r'', LeaveRecordViewSet, basename='leaves')

urlpatterns = [
    path('', include(router.urls)),
]
