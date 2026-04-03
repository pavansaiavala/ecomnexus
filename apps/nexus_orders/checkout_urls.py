from django.urls import path

from apps.nexus_orders.views import CheckoutAssessView

urlpatterns = [
    path('assess/', CheckoutAssessView.as_view(), name='checkout-assess'),
]
