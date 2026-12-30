from django.urls import path
from .adms_views import adms_cdata, adms_devicecmd, adms_getrequest

urlpatterns = [
    path('cdata', adms_cdata, name='adms-cdata'),
    path('cdata.aspx', adms_cdata, name='adms-cdata-aspx'),
    path('getrequest', adms_getrequest, name='adms-getrequest'),
    path('getrequest.aspx', adms_getrequest, name='adms-getrequest-aspx'),
    path('devicecmd', adms_devicecmd, name='adms-devicecmd'),
    path('devicecmd.aspx', adms_devicecmd, name='adms-devicecmd-aspx'),
]
