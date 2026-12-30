from django.urls import path
from .views import DashboardView, ReportView

urlpatterns = [
    path('dashboard/', DashboardView.as_view(), name='dashboard-summary'),
    path('<str:report_type>/', ReportView.as_view(), name='report-detail'),
]
