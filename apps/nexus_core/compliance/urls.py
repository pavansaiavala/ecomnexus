from django.urls import path

from .views import ConsentView, DSAREraseView, DSARExportView

urlpatterns = [
    path('dsar/export/', DSARExportView.as_view(), name='dsar-export'),
    path('dsar/erase/', DSAREraseView.as_view(), name='dsar-erase'),
    path('consent/', ConsentView.as_view(), name='consent'),
]
