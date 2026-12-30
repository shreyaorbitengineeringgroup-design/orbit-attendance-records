from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import AttendancePolicyView, DailyAttendanceViewSet, HolidayViewSet

router = DefaultRouter()
router.register(r'holidays', HolidayViewSet, basename='holidays')
router.register(r'records', DailyAttendanceViewSet, basename='daily-attendance')

urlpatterns = [
    path('policy/', AttendancePolicyView.as_view(), name='attendance-policy'),
    path('', include(router.urls)),
]
