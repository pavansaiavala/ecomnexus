from django.urls import path

from .views import ConsentView, DSAREraseView, DSARExportView, ToSAcceptanceView

urlpatterns = [
    path('dsar/export/', DSARExportView.as_view(), name='dsar-export'),
    path('dsar/erase/', DSAREraseView.as_view(), name='dsar-erase'),
    path('consent/', ConsentView.as_view(), name='consent'),
    path('tos/accept/', ToSAcceptanceView.as_view(), name='tos-accept'),
    path('tos/status/', ToSAcceptanceView.as_view(), name='tos-status'),
]
