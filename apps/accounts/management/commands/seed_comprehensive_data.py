"""
Comprehensive seed data for Nexus OMS - All 9 user roles
Creates realistic test data for development and QA testing
"""
import random
from datetime import datetime, timedelta
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from faker import Faker

fake = Faker('en_IN')


class Command(BaseCommand):
    help = 'Seed comprehensive test data for all user roles'

    def add_arguments(self, parser):
        parser.add_argument(
            '--users',
            type=int,
            default=50,
            help='Number of customers to create (default: 50)'
        )
        parser.add_argument(
            '--orders',
            type=int,
            default=200,
            help='Number of orders to create (default: 200)'
        )
        parser.add_argument(
            '--products',
            type=int,
            default=100,
            help='Number of products to create (default: 100)'
        )
        parser.add_argument(
            '--vendors',
            type=int,
            default=10,
            help='Number of vendors to create (default: 10)'
        )
        parser.add_argument(
            '--clean',
            action='store_true',
            help='Clean existing data before seeding'
        )

    @transaction.atomic
    def handle(self, *args, **options):
        self.stdout.write(self.style.SUCCESS('🌱 Starting comprehensive data seed...'))

        if options['clean']:
            self.stdout.write('🧹 Cleaning existing data...')
            self.clean_data()

        # Create tenant
        self.tenant, _ = self.get_tenant_model().objects.get_or_create(
            domain='demo.nexus.local',
            defaults={
                'name': 'Nexus Demo Store',
                'plan': 'pro',
                'settings': {
                    'currency': 'INR',
                    'timezone': 'Asia/Kolkata',
                    'date_format': 'DD/MM/YYYY',
                }
            }
        )

        # Create all 9 role users
        self.create_role_users()

        # Create categories
        self.create_categories()

        # Create products
        self.create_products(options['products'])

        # Create customers
        self.create_customers(options['users'])

        # Create orders with all statuses
        self.create_orders(options['orders'])

        # Create vendors and purchase orders
        self.create_vendors(options['vendors'])

        # Create returns
        self.create_returns()

        # Create B2B accounts
        self.create_b2b_accounts()

        # Create tickets
        self.create_tickets()

        self.print_summary()

    def get_tenant_model(self):
        from apps.accounts.models import Tenant
        return Tenant

    def get_user_model(self):
        from apps.accounts.models import User
        return User

    def clean_data(self):
        """Remove existing test data"""
        User = self.get_user_model()
        # Keep superuser, delete test users
        User.objects.filter(is_superuser=False, email__contains='@nexus.local').delete()
        User.objects.filter(email__contains='@example.com').delete()

    def create_role_users(self):
        """Create users for all 9 roles with specific test accounts"""
        User = self.get_user_model()

        roles = [
            ('owner@nexus.local', 'OWNER', 'Rajesh Sharma', 'owner'),
            ('superadmin@nexus.local', 'SUPER_ADMIN', 'Priya Patel', 'superadmin'),
            ('ops@nexus.local', 'OPS_MANAGER', 'Amit Kumar', 'opsmanager'),
            ('warehouse@nexus.local', 'WAREHOUSE_OPERATOR', 'Suresh Reddy', 'warehouse'),
            ('csr@nexus.local', 'CSR', 'Neha Gupta', 'csr'),
            ('finance@nexus.local', 'FINANCE_MANAGER', 'Vikram Iyer', 'finance'),
            ('marketing@nexus.local', 'MARKETING', 'Anjali Desai', 'marketing'),
            ('itadmin@nexus.local', 'IT_ADMIN', 'Rahul Joshi', 'itadmin'),
            ('readonly@nexus.local', 'READ_ONLY', 'Kavita Menon', 'readonly'),
        ]

        for email, role, name, username in roles:
            first, last = name.split()
            user, created = User.objects.get_or_create(
                email=email,
                defaults={
                    'username': username,
                    'first_name': first,
                    'last_name': last,
                    'role': role,
                    'tenant': self.tenant,
                    'is_active': True,
                    'phone': f'9{random.randint(100000000, 999999999)}',
                }
            )
            if created:
                user.set_password('Test123!')
                user.save()
                self.stdout.write(f"  Created {role}: {email}")

    def create_categories(self):
        """Create product categories"""
        from apps.catalog.models import Category

        categories = [
            ('Electronics', 'Mobile phones, laptops, accessories'),
            ('Fashion', 'Clothing, footwear, accessories'),
            ('Home & Kitchen', 'Furniture, appliances, cookware'),
            ('Beauty & Personal Care', 'Cosmetics, skincare, grooming'),
            ('Sports & Fitness', 'Equipment, apparel, supplements'),
            ('Books & Stationery', 'Fiction, academic, office supplies'),
            ('Toys & Games', 'Educational, board games, puzzles'),
            ('Health & Wellness', 'Medicines, supplements, devices'),
            ('Automotive', 'Accessories, tools, maintenance'),
            ('Groceries', 'Food, beverages, household items'),
        ]

        self.categories = []
        for name, desc in categories:
            cat, _ = Category.objects.get_or_create(
                tenant=self.tenant,
                name=name,
                defaults={'description': desc}
            )
            self.categories.append(cat)

    def create_products(self, count):
        """Create products with realistic data"""
        from apps.catalog.models import Product

        brands = ['Samsung', 'Apple', 'Sony', 'Nike', 'Adidas', 'Puma', 'LG', 'Philips', 
                  'Dell', 'HP', 'Lenovo', 'Canon', 'Nikon', 'Bose', 'JBL']
        
        product_types = [
            ('Smartphone', 'Electronics', 15000, 80000),
            ('Laptop', 'Electronics', 35000, 150000),
            ('Headphones', 'Electronics', 1500, 25000),
            ('T-Shirt', 'Fashion', 499, 2999),
            ('Jeans', 'Fashion', 1299, 4999),
            ('Sneakers', 'Fashion', 2499, 14999),
            ('Blender', 'Home & Kitchen', 1500, 8000),
            ('Microwave', 'Home & Kitchen', 5000, 25000),
            ('Face Cream', 'Beauty & Personal Care', 299, 2999),
            ('Perfume', 'Beauty & Personal Care', 999, 5999),
            ('Yoga Mat', 'Sports & Fitness', 499, 2999),
            ('Protein Powder', 'Sports & Fitness', 1500, 5000),
        ]

        self.products = []
        for i in range(count):
            ptype, cat_name, min_price, max_price = random.choice(product_types)
            category = next(c for c in self.categories if c.name == cat_name)
            brand = random.choice(brands)
            
            cost = random.randint(min_price, max_price)
            selling = int(cost * random.uniform(1.2, 2.0))
            
            product = Product.objects.create(
                tenant=self.tenant,
                sku=f'NXS-{category.id:02d}{i+1:04d}',
                name=f'{brand} {ptype} {fake.word().title()}',
                description=fake.paragraph(),
                category=category,
                cost_price=cost * 100,  # Store in paise
                selling_price=selling * 100,
                mrp=int(selling * 1.2) * 100,
                stock_quantity=random.randint(5, 500),
                reorder_point=random.randint(10, 50),
                weight_grams=random.randint(100, 5000),
                is_active=True,
                barcode=f'890{random.randint(1000000000, 9999999999)}',
                hsn_code=random.choice(['8517', '6203', '8471', '3304', '9506']),
                gst_rate=random.choice([5, 12, 18, 28]),
            )
            
            # Create stock buckets
            self.create_stock_buckets(product)
            self.products.append(product)

        self.stdout.write(f"  Created {len(self.products)} products")

    def create_stock_buckets(self, product):
        """Create inventory stock buckets"""
        from apps.inventory.models import StockBucket
        
        locations = ['Mumbai-WH', 'Delhi-WH', 'Bangalore-WH']
        buckets = ['Available', 'Reserved', 'QC-Hold', 'Returns']
        
        total = product.stock_quantity
        available = int(total * 0.7)
        reserved = int(total * 0.2)
        qc_hold = int(total * 0.05)
        returns = total - available - reserved - qc_hold

        for loc in locations:
            for bucket, qty in zip(buckets, [available, reserved, qc_hold, returns]):
                if qty > 0:
                    StockBucket.objects.get_or_create(
                        tenant=self.tenant,
                        product=product,
                        location=loc,
                        bucket=bucket,
                        defaults={'quantity': qty}
                    )

    def create_customers(self, count):
        """Create customer users"""
        from apps.accounts.models import User, Address

        self.customers = []
        cities = ['Mumbai', 'Delhi', 'Bangalore', 'Hyderabad', 'Chennai', 
                  'Kolkata', 'Pune', 'Ahmedabad', 'Jaipur', 'Lucknow']
        states = ['Maharashtra', 'Delhi', 'Karnataka', 'Telangana', 'Tamil Nadu',
                  'West Bengal', 'Maharashtra', 'Gujarat', 'Rajasthan', 'Uttar Pradesh']

        for i in range(count):
            email = f'customer{i+1}@example.com'
            city = random.choice(cities)
            state = states[cities.index(city)]
            
            customer, _ = User.objects.get_or_create(
                email=email,
                defaults={
                    'username': f'customer{i+1}',
                    'first_name': fake.first_name(),
                    'last_name': fake.last_name(),
                    'role': 'READ_ONLY',  # Regular customers
                    'tenant': self.tenant,
                    'phone': f'9{random.randint(100000000, 999999999)}',
                    'is_active': True,
                }
            )

            # Create address
            Address.objects.get_or_create(
                user=customer,
                is_default=True,
                defaults={
                    'line1': fake.street_address(),
                    'city': city,
                    'state': state,
                    'pincode': random.randint(110001, 999999),
                    'country': 'India',
                }
            )
            
            self.customers.append(customer)

        self.stdout.write(f"  Created {len(self.customers)} customers")

    def create_orders(self, count):
        """Create orders across all statuses"""
        from apps.orders.models import Order, OrderItem, OrderNote

        statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 
                   'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']
        status_weights = [0.1, 0.1, 0.15, 0.1, 0.15, 0.1, 0.25, 0.05]

        priorities = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL']
        payment_methods = ['COD', 'CARD', 'UPI', 'NETBANKING', 'WALLET']
        channels = ['website', 'amazon', 'flipkart', 'myntra', 'instagram']

        self.orders = []
        for i in range(count):
            customer = random.choice(self.customers)
            status = random.choices(statuses, weights=status_weights)[0]
            priority = random.choices(priorities, weights=[0.3, 0.5, 0.15, 0.05])[0]
            
            # Random date in last 90 days
            created_at = timezone.now() - timedelta(days=random.randint(0, 90))
            
            # Calculate totals
            items_count = random.randint(1, 5)
            subtotal = 0
            
            order = Order.objects.create(
                tenant=self.tenant,
                customer=customer,
                order_number=f'ORD-{created_at.year}{i+1000:05d}',
                status=status,
                priority=priority,
                created_at=created_at,
                updated_at=created_at + timedelta(hours=random.randint(1, 48)),
                payment_method=random.choice(payment_methods),
                payment_status='PAID' if status != 'PENDING' and random.random() > 0.1 else 'PENDING',
                channel=random.choice(channels),
                notes=fake.sentence() if random.random() > 0.7 else '',
            )

            # Create order items
            for _ in range(items_count):
                product = random.choice(self.products)
                qty = random.randint(1, 3)
                price = product.selling_price
                subtotal += price * qty
                
                OrderItem.objects.create(
                    order=order,
                    product=product,
                    quantity=qty,
                    unit_price=price,
                    total=price * qty,
                )

            # Update order totals
            tax = int(subtotal * 0.18)  # 18% GST
            shipping = 0 if subtotal > 50000 else random.choice([0, 4990, 9990])  # Free above ₹500
            order.subtotal = subtotal
            order.tax_total = tax
            order.shipping_total = shipping
            order.discount_total = random.randint(0, int(subtotal * 0.1)) if random.random() > 0.7 else 0
            order.total = subtotal + tax + shipping - order.discount_total
            order.save()

            # Add random notes
            if random.random() > 0.6:
                for _ in range(random.randint(1, 3)):
                    OrderNote.objects.create(
                        order=order,
                        note=fake.sentence(),
                        created_by=random.choice(self.get_user_model().objects.filter(role__in=['CSR', 'OPS_MANAGER'])),
                        is_internal=random.random() > 0.5,
                    )

            self.orders.append(order)

        self.stdout.write(f"  Created {len(self.orders)} orders")

    def create_vendors(self, count):
        """Create vendors with purchase orders"""
        from apps.vendors.models import Vendor, PurchaseOrder

        self.vendors = []
        for i in range(count):
            vendor = Vendor.objects.create(
                tenant=self.tenant,
                name=fake.company(),
                contact_name=fake.name(),
                email=fake.company_email(),
                phone=f'9{random.randint(100000000, 999999999)}',
                gstin=f'{random.randint(10, 99)}{fake.bothify(text="?????####?")}1Z{random.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")}',
                address=fake.address(),
                is_active=True,
                kyc_status=random.choice(['APPROVED', 'APPROVED', 'APPROVED', 'PENDING']),
                payment_terms='Net 30',
                outstanding_payable=random.randint(0, 5000000),
            )
            self.vendors.append(vendor)

            # Create purchase orders
            for _ in range(random.randint(1, 5)):
                po = PurchaseOrder.objects.create(
                    tenant=self.tenant,
                    vendor=vendor,
                    po_number=f'PO-{timezone.now().year}-{random.randint(1000, 9999)}',
                    status=random.choice(['DRAFT', 'SENT', 'PARTIAL', 'RECEIVED', 'CLOSED']),
                    total_amount=random.randint(50000, 5000000),
                    created_at=timezone.now() - timedelta(days=random.randint(0, 60)),
                )

        self.stdout.write(f"  Created {len(self.vendors)} vendors")

    def create_returns(self):
        """Create return requests"""
        from apps.returns.models import Return, ReturnItem, ReturnPolicy

        # Create return policy
        ReturnPolicy.objects.get_or_create(
            tenant=self.tenant,
            defaults={
                'name': 'Standard 30-Day Return',
                'window_days': 30,
                'requires_qc': True,
                'auto_approve': False,
                'restocking_fee_percent': 0,
                'allowed_reasons': ['defective', 'wrong_item', 'not_as_described', 'changed_mind', 'damaged'],
            }
        )

        # Create returns for delivered orders
        delivered_orders = [o for o in self.orders if o.status == 'DELIVERED']
        return_count = min(len(delivered_orders) // 10, 20)  # ~10% return rate

        for order in random.sample(delivered_orders, return_count):
            ret = Return.objects.create(
                tenant=self.tenant,
                order=order,
                customer=order.customer,
                status=random.choice(['REQUESTED', 'APPROVED', 'QC', 'REFUNDED', 'CLOSED']),
                reason=random.choice(['defective', 'wrong_item', 'not_as_described', 'changed_mind']),
                refund_amount=order.total,
                refund_status='PENDING',
                created_at=order.created_at + timedelta(days=random.randint(1, 15)),
            )

            # Create return items
            for item in order.items.all():
                ReturnItem.objects.create(
                    return_request=ret,
                    order_item=item,
                    quantity=random.randint(1, item.quantity),
                    reason=ret.reason,
                    qc_grade=random.choice(['A', 'B', 'C', None]) if ret.status in ['QC', 'REFUNDED', 'CLOSED'] else None,
                )

        self.stdout.write(f"  Created {return_count} returns")

    def create_b2b_accounts(self):
        """Create B2B wholesale accounts"""
        from apps.b2b.models import B2BAccount

        b2b_companies = [
            ('TechWorld Retail Pvt Ltd', 'Mumbai', 'GST1234567890'),
            ('Global Electronics Inc', 'Delhi', 'GST0987654321'),
            ('Retail Solutions Ltd', 'Bangalore', 'GST1122334455'),
            ('Future Mart', 'Hyderabad', 'GST5566778899'),
            ('Prime Distributors', 'Chennai', 'GST9988776655'),
        ]

        for name, city, gstin in b2b_companies:
            B2BAccount.objects.get_or_create(
                tenant=self.tenant,
                company_name=name,
                defaults={
                    'contact_name': fake.name(),
                    'email': fake.company_email(),
                    'phone': f'9{random.randint(100000000, 999999999)}',
                    'gstin': gstin,
                    'credit_limit': random.randint(500000, 5000000) * 100,
                    'outstanding': random.randint(0, 200000) * 100,
                    'is_approved': True,
                    'payment_terms': 'Net 45',
                }
            )

        self.stdout.write(f"  Created {len(b2b_companies)} B2B accounts")

    def create_tickets(self):
        """Create support tickets"""
        from apps.tickets.models import Ticket

        categories = ['ORDER', 'RETURN', 'PAYMENT', 'PRODUCT', 'ACCOUNT', 'GENERAL']
        priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
        statuses = ['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED']

        for _ in range(30):
            customer = random.choice(self.customers)
            order = random.choice(self.orders) if random.random() > 0.3 else None

            Ticket.objects.create(
                tenant=self.tenant,
                customer=customer,
                order=order,
                category=random.choice(categories),
                subject=fake.sentence(),
                description=fake.paragraph(),
                priority=random.choices(priorities, weights=[0.3, 0.4, 0.2, 0.1])[0],
                status=random.choices(statuses, weights=[0.2, 0.3, 0.1, 0.3, 0.1])[0],
                assigned_to=random.choice(list(self.get_user_model().objects.filter(role='CSR'))) if random.random() > 0.3 else None,
                created_at=timezone.now() - timedelta(days=random.randint(0, 30)),
            )

        self.stdout.write("  Created 30 support tickets")

    def print_summary(self):
        """Print final summary"""
        self.stdout.write(self.style.SUCCESS('\n' + '='*50))
        self.stdout.write(self.style.SUCCESS('✅ Seed complete!'))
        self.stdout.write(self.style.SUCCESS('='*50))
        self.stdout.write('')
        self.stdout.write('📊 Test Accounts (Password: Test123!)')
        self.stdout.write('  • owner@nexus.local (OWNER) - Full access')
        self.stdout.write('  • superadmin@nexus.local (SUPER_ADMIN) - Admin access')
        self.stdout.write('  • ops@nexus.local (OPS_MANAGER) - Operations')
        self.stdout.write('  • warehouse@nexus.local (WAREHOUSE_OPERATOR) - Pick/Pack')
        self.stdout.write('  • csr@nexus.local (CSR) - Customer support')
        self.stdout.write('  • finance@nexus.local (FINANCE_MANAGER) - Billing')
        self.stdout.write('  • marketing@nexus.local (MARKETING) - Campaigns')
        self.stdout.write('  • itadmin@nexus.local (IT_ADMIN) - Settings/API')
        self.stdout.write('  • readonly@nexus.local (READ_ONLY) - View only')
        self.stdout.write('')
        self.stdout.write('📦 Data Created:')
        self.stdout.write(f'  • {len(self.customers)} customers')
        self.stdout.write(f'  • {len(self.products)} products')
        self.stdout.write(f'  • {len(self.orders)} orders')
        self.stdout.write(f'  • {len(self.vendors)} vendors')
        self.stdout.write('')
        self.stdout.write(self.style.WARNING('💡 Tip: Use these accounts to test RBAC'))
