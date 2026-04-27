// Nexus OMS — Indian e-commerce mock data

export function paginate<T>(items: T[], page = 1, pageSize = 20): { count: number; next: null; previous: null; results: T[] } {
  const start = (page - 1) * pageSize;
  return { count: items.length, next: null, previous: null, results: items.slice(start, start + pageSize) };
}
export function findById<T extends { id: string }>(items: T[], id: string): T | undefined {
  return items.find(i => i.id === id);
}

const mockData = {
  auth: {
    user: { id: '1', email: 'admin@nexusoms.com', first_name: 'Arjun', last_name: 'Sharma', role: 'OWNER', is_active: true, is_staff: true, is_superuser: true, phone: '+919876543210', avatar: null, tenant: { id: '1', name: 'Nexus Demo Store', plan: 'BUSINESS', gstin: '29ABCDE1234F1Z5' } },
    tokens: { access: 'mock-access-token-admin', refresh: 'mock-refresh-token-admin' },
  },

  users: [
    { id: '1', email: 'admin@nexusoms.com', first_name: 'Arjun', last_name: 'Sharma', role: 'SUPER_ADMIN', is_active: true, phone: '+919876543210', last_login: '2024-01-15T09:00:00Z', date_joined: '2023-01-01T00:00:00Z' },
    { id: '2', email: 'priya.menon@nexusoms.com', first_name: 'Priya', last_name: 'Menon', role: 'SUPER_ADMIN', is_active: true, phone: '+919876543211', last_login: '2024-01-15T08:30:00Z', date_joined: '2023-02-15T00:00:00Z' },
    { id: '3', email: 'rahul.gupta@nexusoms.com', first_name: 'Rahul', last_name: 'Gupta', role: 'OPS_MANAGER', is_active: true, phone: '+919876543212', last_login: '2024-01-14T17:00:00Z', date_joined: '2023-03-10T00:00:00Z' },
    { id: '4', email: 'neha.iyer@nexusoms.com', first_name: 'Neha', last_name: 'Iyer', role: 'OPS_MANAGER', is_active: true, phone: '+919876543213', last_login: '2024-01-15T07:45:00Z', date_joined: '2023-04-05T00:00:00Z' },
    { id: '5', email: 'vikram.patel@nexusoms.com', first_name: 'Vikram', last_name: 'Patel', role: 'CSR', is_active: true, phone: '+919876543214', last_login: '2024-01-15T09:15:00Z', date_joined: '2023-05-20T00:00:00Z' },
    { id: '6', email: 'sunita.rao@nexusoms.com', first_name: 'Sunita', last_name: 'Rao', role: 'CSR', is_active: true, phone: '+919876543215', last_login: '2024-01-14T16:30:00Z', date_joined: '2023-06-01T00:00:00Z' },
    { id: '7', email: 'amit.joshi@nexusoms.com', first_name: 'Amit', last_name: 'Joshi', role: 'CSR', is_active: false, phone: '+919876543216', last_login: '2024-01-10T11:00:00Z', date_joined: '2023-07-15T00:00:00Z' },
    { id: '8', email: 'kavita.nair@nexusoms.com', first_name: 'Kavita', last_name: 'Nair', role: 'READ_ONLY', is_active: true, phone: '+919876543217', last_login: '2024-01-13T14:00:00Z', date_joined: '2023-08-20T00:00:00Z' },
    { id: '9', email: 'deepak.singh@nexusoms.com', first_name: 'Deepak', last_name: 'Singh', role: 'CSR', is_active: true, phone: '+919876543218', last_login: '2024-01-15T08:00:00Z', date_joined: '2023-09-05T00:00:00Z' },
    { id: '10', email: 'ananya.reddy@nexusoms.com', first_name: 'Ananya', last_name: 'Reddy', role: 'OPS_MANAGER', is_active: true, phone: '+919876543219', last_login: '2024-01-14T18:00:00Z', date_joined: '2023-10-01T00:00:00Z' },
    { id: '11', email: 'rohit.kumar@nexusoms.com', first_name: 'Rohit', last_name: 'Kumar', role: 'CSR', is_active: true, phone: '+919876543220', last_login: '2024-01-15T10:00:00Z', date_joined: '2023-10-15T00:00:00Z' },
    { id: '12', email: 'meena.pillai@nexusoms.com', first_name: 'Meena', last_name: 'Pillai', role: 'READ_ONLY', is_active: true, phone: '+919876543221', last_login: '2024-01-12T09:30:00Z', date_joined: '2023-11-01T00:00:00Z' },
    { id: '13', email: 'sanjay.trivedi@nexusoms.com', first_name: 'Sanjay', last_name: 'Trivedi', role: 'CSR', is_active: true, phone: '+919876543222', last_login: '2024-01-15T07:00:00Z', date_joined: '2023-11-20T00:00:00Z' },
    { id: '14', email: 'pooja.verma@nexusoms.com', first_name: 'Pooja', last_name: 'Verma', role: 'SUPER_ADMIN', is_active: true, phone: '+919876543223', last_login: '2024-01-15T08:45:00Z', date_joined: '2023-12-01T00:00:00Z' },
    { id: '15', email: 'arun.das@nexusoms.com', first_name: 'Arun', last_name: 'Das', role: 'READ_ONLY', is_active: false, phone: '+919876543224', last_login: '2024-01-05T11:00:00Z', date_joined: '2023-12-15T00:00:00Z' },
  ],

  orders: [
    { id: 'ord-001', order_number: 'ORD-2024-001', channel: 'SHOPIFY', customer_name: 'Kiran Bose', customer_email: 'kiran.bose@gmail.com', customer_phone: '+919811000001', status: 'DELIVERED', payment_method: 'PREPAID', grand_total_paise: 134900, items_count: 2, created_at: '2024-01-01T10:00:00Z', shipping_address: { line1: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' }, sla_due: '2024-01-03T10:00:00Z', carrier_name: 'Blue Dart', awb_number: 'BD1234567890', tags: ['vip'], priority: 'NORMAL' },
    { id: 'ord-002', order_number: 'ORD-2024-002', channel: 'AMAZON', customer_name: 'Preethi Subramaniam', customer_email: 'preethi.s@gmail.com', customer_phone: '+919811000002', status: 'SHIPPED', payment_method: 'PREPAID', grand_total_paise: 299900, items_count: 1, created_at: '2024-01-02T11:00:00Z', shipping_address: { line1: '45 Anna Salai', city: 'Chennai', state: 'Tamil Nadu', pincode: '600002' }, sla_due: '2024-01-16T11:00:00Z', carrier_name: 'Delhivery', awb_number: 'DL9876543210', tags: [], priority: 'HIGH' },
    { id: 'ord-003', order_number: 'ORD-2024-003', channel: 'FLIPKART', customer_name: 'Mohammed Irfan', customer_email: 'irfan.m@gmail.com', customer_phone: '+919811000003', status: 'PROCESSING', payment_method: 'COD', grand_total_paise: 89900, items_count: 3, created_at: '2024-01-03T09:30:00Z', shipping_address: { line1: '78 Banjara Hills', city: 'Hyderabad', state: 'Telangana', pincode: '500034' }, sla_due: '2024-01-05T09:30:00Z', carrier_name: 'Ekart', awb_number: 'EK1122334455', tags: ['cod'], priority: 'NORMAL' },
    { id: 'ord-004', order_number: 'ORD-2024-004', channel: 'WEBSITE', customer_name: 'Ritu Agarwal', customer_email: 'ritu.a@gmail.com', customer_phone: '+919811000004', status: 'PENDING', payment_method: 'PREPAID', grand_total_paise: 459900, items_count: 1, created_at: '2024-01-14T14:00:00Z', shipping_address: { line1: '5 Connaught Place', city: 'New Delhi', state: 'Delhi', pincode: '110001' }, sla_due: '2024-01-15T14:00:00Z', carrier_name: null, awb_number: null, tags: ['new'], priority: 'URGENT' },
    { id: 'ord-005', order_number: 'ORD-2024-005', channel: 'SHOPIFY', customer_name: 'Suresh Nadar', customer_email: 'suresh.n@gmail.com', customer_phone: '+919811000005', status: 'CANCELLED', payment_method: 'PREPAID', grand_total_paise: 34900, items_count: 1, created_at: '2024-01-04T08:00:00Z', shipping_address: { line1: '22 FC Road', city: 'Pune', state: 'Maharashtra', pincode: '411004' }, sla_due: '2024-01-06T08:00:00Z', carrier_name: null, awb_number: null, tags: ['cancelled'], priority: 'LOW' },
    { id: 'ord-006', order_number: 'ORD-2024-006', channel: 'AMAZON', customer_name: 'Geeta Mishra', customer_email: 'geeta.m@gmail.com', customer_phone: '+919811000006', status: 'PACKED', payment_method: 'COD', grand_total_paise: 74900, items_count: 2, created_at: '2024-01-13T12:00:00Z', shipping_address: { line1: '9 Hazratganj', city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' }, sla_due: '2024-01-15T12:00:00Z', carrier_name: 'DTDC', awb_number: 'DTDC5544332211', tags: ['cod'], priority: 'HIGH' },
    { id: 'ord-007', order_number: 'ORD-2024-007', channel: 'MANUAL', customer_name: 'Harish Chandra', customer_email: 'harish.c@gmail.com', customer_phone: '+919811000007', status: 'CONFIRMED', payment_method: 'PREPAID', grand_total_paise: 199900, items_count: 2, created_at: '2024-01-14T16:30:00Z', shipping_address: { line1: '34 CG Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009' }, sla_due: '2024-01-16T16:30:00Z', carrier_name: null, awb_number: null, tags: [], priority: 'NORMAL' },
    { id: 'ord-008', order_number: 'ORD-2024-008', channel: 'FLIPKART', customer_name: 'Lalitha Krishnan', customer_email: 'lalitha.k@gmail.com', customer_phone: '+919811000008', status: 'RETURN_REQUESTED', payment_method: 'PREPAID', grand_total_paise: 119900, items_count: 1, created_at: '2024-01-05T10:00:00Z', shipping_address: { line1: '67 Beach Road', city: 'Kochi', state: 'Kerala', pincode: '682001' }, sla_due: '2024-01-07T10:00:00Z', carrier_name: 'Blue Dart', awb_number: 'BD9988776655', tags: ['return'], priority: 'HIGH' },
    { id: 'ord-009', order_number: 'ORD-2024-009', channel: 'WEBSITE', customer_name: 'Tanvir Ahmed', customer_email: 'tanvir.a@gmail.com', customer_phone: '+919811000009', status: 'READY_TO_SHIP', payment_method: 'PREPAID', grand_total_paise: 349900, items_count: 3, created_at: '2024-01-14T09:00:00Z', shipping_address: { line1: '11 Park Street', city: 'Kolkata', state: 'West Bengal', pincode: '700016' }, sla_due: '2024-01-15T09:00:00Z', carrier_name: 'Xpressbees', awb_number: 'XB2233445566', tags: [], priority: 'URGENT' },
    { id: 'ord-010', order_number: 'ORD-2024-010', channel: 'AMAZON', customer_name: 'Divya Pillai', customer_email: 'divya.p@gmail.com', customer_phone: '+919811000010', status: 'DELIVERED', payment_method: 'COD', grand_total_paise: 54900, items_count: 2, created_at: '2024-01-06T13:00:00Z', shipping_address: { line1: '3 Rajiv Chowk', city: 'Jaipur', state: 'Rajasthan', pincode: '302001' }, sla_due: '2024-01-08T13:00:00Z', carrier_name: 'DTDC', awb_number: 'DTDC1234509876', tags: ['cod'], priority: 'NORMAL' },
    { id: 'ord-011', order_number: 'ORD-2024-011', channel: 'SHOPIFY', customer_name: 'Naveen Prakash', customer_email: 'naveen.p@gmail.com', customer_phone: '+919811000011', status: 'PROCESSING', payment_method: 'PREPAID', grand_total_paise: 699900, items_count: 1, created_at: '2024-01-14T11:00:00Z', shipping_address: { line1: '88 Residency Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560025' }, sla_due: '2024-01-16T11:00:00Z', carrier_name: 'Blue Dart', awb_number: null, tags: ['vip', 'bulk'], priority: 'HIGH' },
    { id: 'ord-012', order_number: 'ORD-2024-012', channel: 'MANUAL', customer_name: 'Shreya Bhatt', customer_email: 'shreya.b@gmail.com', customer_phone: '+919811000012', status: 'SHIPPED', payment_method: 'PREPAID', grand_total_paise: 159900, items_count: 4, created_at: '2024-01-13T15:00:00Z', shipping_address: { line1: '19 Nehru Nagar', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462003' }, sla_due: '2024-01-15T15:00:00Z', carrier_name: 'Delhivery', awb_number: 'DL4455667788', tags: [], priority: 'NORMAL' },
    { id: 'ord-013', order_number: 'ORD-2024-013', channel: 'FLIPKART', customer_name: 'Jagdish Thakur', customer_email: 'jagdish.t@gmail.com', customer_phone: '+919811000013', status: 'PENDING', payment_method: 'COD', grand_total_paise: 44900, items_count: 1, created_at: '2024-01-15T08:00:00Z', shipping_address: { line1: '55 Tilak Road', city: 'Nagpur', state: 'Maharashtra', pincode: '440001' }, sla_due: '2024-01-15T18:00:00Z', carrier_name: null, awb_number: null, tags: ['cod', 'new'], priority: 'URGENT' },
    { id: 'ord-014', order_number: 'ORD-2024-014', channel: 'AMAZON', customer_name: 'Padmavathi Rajan', customer_email: 'padma.r@gmail.com', customer_phone: '+919811000014', status: 'CONFIRMED', payment_method: 'PREPAID', grand_total_paise: 239900, items_count: 2, created_at: '2024-01-15T07:30:00Z', shipping_address: { line1: '2 Kamarajar Salai', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }, sla_due: '2024-01-17T07:30:00Z', carrier_name: null, awb_number: null, tags: [], priority: 'NORMAL' },
    { id: 'ord-015', order_number: 'ORD-2024-015', channel: 'WEBSITE', customer_name: 'Bharat Sahu', customer_email: 'bharat.s@gmail.com', customer_phone: '+919811000015', status: 'PACKED', payment_method: 'PREPAID', grand_total_paise: 549900, items_count: 2, created_at: '2024-01-14T20:00:00Z', shipping_address: { line1: '41 Civil Lines', city: 'Raipur', state: 'Chhattisgarh', pincode: '492001' }, sla_due: '2024-01-15T20:00:00Z', carrier_name: 'Xpressbees', awb_number: null, tags: ['express'], priority: 'URGENT' },
    { id: 'ord-016', order_number: 'ORD-2024-016', channel: 'SHOPIFY', customer_name: 'Chitra Lal', customer_email: 'chitra.l@gmail.com', customer_phone: '+919811000016', status: 'DELIVERED', payment_method: 'PREPAID', grand_total_paise: 89900, items_count: 3, created_at: '2024-01-08T09:00:00Z', shipping_address: { line1: '6 Mall Road', city: 'Amritsar', state: 'Punjab', pincode: '143001' }, sla_due: '2024-01-10T09:00:00Z', carrier_name: 'DTDC', awb_number: 'DTDC7766554433', tags: [], priority: 'NORMAL' },
    { id: 'ord-017', order_number: 'ORD-2024-017', channel: 'AMAZON', customer_name: 'Rajan Nambiar', customer_email: 'rajan.n@gmail.com', customer_phone: '+919811000017', status: 'RETURN_REQUESTED', payment_method: 'PREPAID', grand_total_paise: 179900, items_count: 1, created_at: '2024-01-09T10:00:00Z', shipping_address: { line1: '14 Rajaji Nagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560010' }, sla_due: '2024-01-11T10:00:00Z', carrier_name: 'Blue Dart', awb_number: 'BD2233445566', tags: ['return', 'vip'], priority: 'HIGH' },
    { id: 'ord-018', order_number: 'ORD-2024-018', channel: 'FLIPKART', customer_name: 'Savita Jadhav', customer_email: 'savita.j@gmail.com', customer_phone: '+919811000018', status: 'SHIPPED', payment_method: 'COD', grand_total_paise: 64900, items_count: 2, created_at: '2024-01-13T14:00:00Z', shipping_address: { line1: '33 Shivaji Nagar', city: 'Pune', state: 'Maharashtra', pincode: '411005' }, sla_due: '2024-01-15T14:00:00Z', carrier_name: 'Ekart', awb_number: 'EK9988001122', tags: ['cod'], priority: 'NORMAL' },
    { id: 'ord-019', order_number: 'ORD-2024-019', channel: 'WEBSITE', customer_name: 'Manoj Tiwari', customer_email: 'manoj.t@gmail.com', customer_phone: '+919811000019', status: 'PROCESSING', payment_method: 'PREPAID', grand_total_paise: 399900, items_count: 1, created_at: '2024-01-15T06:00:00Z', shipping_address: { line1: '77 Ashok Nagar', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001' }, sla_due: '2024-01-17T06:00:00Z', carrier_name: null, awb_number: null, tags: [], priority: 'NORMAL' },
    { id: 'ord-020', order_number: 'ORD-2024-020', channel: 'MANUAL', customer_name: 'Farida Sheikh', customer_email: 'farida.s@gmail.com', customer_phone: '+919811000020', status: 'CONFIRMED', payment_method: 'PREPAID', grand_total_paise: 1299900, items_count: 5, created_at: '2024-01-15T09:00:00Z', shipping_address: { line1: '1 Sarojini Nagar', city: 'New Delhi', state: 'Delhi', pincode: '110023' }, sla_due: '2024-01-17T09:00:00Z', carrier_name: null, awb_number: null, tags: ['bulk', 'vip'], priority: 'HIGH' },
    ...[21,22,23,24,25].map(n => ({ id: `ord-0${n}`, order_number: `ORD-2024-0${n}`, channel: ['AMAZON','FLIPKART','SHOPIFY','WEBSITE','MANUAL'][n%5] as 'AMAZON'|'FLIPKART'|'SHOPIFY'|'WEBSITE'|'MANUAL', customer_name: ['Anil Kapoor','Sundar Pichai','Lakshmi Devi','Ramesh Babu','Gita Rani'][n-21], customer_email: `customer${n}@example.com`, customer_phone: `+9198110000${n}`, status: ['DELIVERED','SHIPPED','PENDING','PROCESSING','CONFIRMED'][n%5] as 'DELIVERED'|'SHIPPED'|'PENDING'|'PROCESSING'|'CONFIRMED', payment_method: n%2===0?'PREPAID':'COD', grand_total_paise: (n*3+1)*9900, items_count: (n%4)+1, created_at: `2024-01-${String(n-10).padStart(2,'0')}T10:00:00Z`, shipping_address: { line1: `${n} Test Road`, city: 'Mumbai', state: 'Maharashtra', pincode: '400001' }, sla_due: `2024-01-${String(n-8).padStart(2,'0')}T10:00:00Z`, carrier_name: ['DTDC','Blue Dart','Delhivery'][n%3], awb_number: `AWB${n}00000`, tags: [], priority: 'NORMAL' as 'NORMAL' })),
    ...[26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50].map(n => ({ id: `ord-0${n}`, order_number: `ORD-2024-0${n}`, channel: ['AMAZON','FLIPKART','SHOPIFY'][n%3] as 'AMAZON'|'FLIPKART'|'SHOPIFY', customer_name: `Customer ${n}`, customer_email: `cust${n}@example.com`, customer_phone: `+9198110${String(n).padStart(5,'0')}`, status: ['DELIVERED','SHIPPED','PROCESSING','PACKED','CANCELLED'][n%5] as 'DELIVERED'|'SHIPPED'|'PROCESSING'|'PACKED'|'CANCELLED', payment_method: n%3===0?'COD':'PREPAID', grand_total_paise: (n*2+5)*4900, items_count: (n%3)+1, created_at: `2024-01-${String((n%28)+1).padStart(2,'0')}T${String(n%24).padStart(2,'0')}:00:00Z`, shipping_address: { line1: `${n} Sample Street`, city: ['Delhi','Mumbai','Bengaluru','Chennai','Hyderabad'][n%5], state: ['Delhi','Maharashtra','Karnataka','Tamil Nadu','Telangana'][n%5], pincode: ['110001','400001','560001','600001','500001'][n%5] }, sla_due: `2024-01-${String(Math.min((n%28)+3,28)).padStart(2,'0')}T10:00:00Z`, carrier_name: ['Delhivery','Blue Dart','DTDC','Ekart','Xpressbees'][n%5], awb_number: `AWB${n}12345`, tags: n%7===0?['vip']:[], priority: ['LOW','NORMAL','HIGH','URGENT'][n%4] as 'LOW'|'NORMAL'|'HIGH'|'URGENT' })),
  ],

  products: [
    { id: 'p-001', sku: 'SKU-ELEC-001', name: 'boAt Rockerz 450 Bluetooth Headphone', description: 'Wireless headphone with 15hr battery', category: 'Electronics', brand: 'boAt', price_paise: 149900, cost_price_paise: 89900, mrp_paise: 199900, is_active: true, is_archived: false, stock_quantity: 45, images: [{ id: 'img-1', url: 'https://placehold.co/400x400?text=boAt+Rockerz', is_primary: true }], weight_grams: 250, hsn_code: '8518300', gst_rate: 18, variants: [{ color: 'Black' }, { color: 'Blue' }, { color: 'Red' }] },
    { id: 'p-002', sku: 'SKU-ELEC-002', name: 'Realme Narzo 60 5G Smartphone', description: '6.74" FHD+ display, 64MP camera, 5000mAh', category: 'Electronics', brand: 'Realme', price_paise: 1699900, cost_price_paise: 1299900, mrp_paise: 1999900, is_active: true, is_archived: false, stock_quantity: 12, images: [{ id: 'img-2', url: 'https://placehold.co/400x400?text=Realme+Narzo', is_primary: true }], weight_grams: 189, hsn_code: '8517120', gst_rate: 18, variants: [{ color: 'Mars Orange', storage: '128GB' }, { color: 'Cosmic Black', storage: '128GB' }] },
    { id: 'p-003', sku: 'SKU-CLOT-001', name: 'Manyavar Men\'s Kurta Set', description: 'Cotton blend, festive wear', category: 'Clothing', brand: 'Manyavar', price_paise: 299900, cost_price_paise: 149900, mrp_paise: 399900, is_active: true, is_archived: false, stock_quantity: 28, images: [{ id: 'img-3', url: 'https://placehold.co/400x400?text=Manyavar+Kurta', is_primary: true }], weight_grams: 400, hsn_code: '6205200', gst_rate: 5, variants: [{ size: 'S' }, { size: 'M' }, { size: 'L' }, { size: 'XL' }, { size: 'XXL' }] },
    { id: 'p-004', sku: 'SKU-HOME-001', name: 'Prestige Induction Cooktop PIC 20', description: '2000W, crystal glass plate, 8 preset menus', category: 'Home', brand: 'Prestige', price_paise: 349900, cost_price_paise: 199900, mrp_paise: 449900, is_active: true, is_archived: false, stock_quantity: 19, images: [{ id: 'img-4', url: 'https://placehold.co/400x400?text=Prestige+Induction', is_primary: true }], weight_grams: 1800, hsn_code: '8516600', gst_rate: 12, variants: [] },
    { id: 'p-005', sku: 'SKU-BEAU-001', name: 'Mamaearth Vitamin C Face Serum', description: '30ml, with niacinamide, brightening formula', category: 'Beauty', brand: 'Mamaearth', price_paise: 59900, cost_price_paise: 28900, mrp_paise: 74900, is_active: true, is_archived: false, stock_quantity: 67, images: [{ id: 'img-5', url: 'https://placehold.co/400x400?text=Mamaearth+Serum', is_primary: true }], weight_grams: 80, hsn_code: '3304990', gst_rate: 18, variants: [] },
    { id: 'p-006', sku: 'SKU-BOOK-001', name: 'Atomic Habits (Hindi Edition)', description: 'By James Clear — Hindi translation', category: 'Books', brand: 'Penguin', price_paise: 39900, cost_price_paise: 18900, mrp_paise: 49900, is_active: true, is_archived: false, stock_quantity: 82, images: [{ id: 'img-6', url: 'https://placehold.co/400x400?text=Atomic+Habits', is_primary: true }], weight_grams: 320, hsn_code: '4901990', gst_rate: 0, variants: [] },
    { id: 'p-007', sku: 'SKU-ELEC-003', name: 'Noise ColorFit Pro 4 Smartwatch', description: '1.78" AMOLED, BT calling, SpO2', category: 'Electronics', brand: 'Noise', price_paise: 349900, cost_price_paise: 189900, mrp_paise: 499900, is_active: true, is_archived: false, stock_quantity: 33, images: [{ id: 'img-7', url: 'https://placehold.co/400x400?text=Noise+Watch', is_primary: true }], weight_grams: 45, hsn_code: '9102990', gst_rate: 18, variants: [{ color: 'Jet Black' }, { color: 'Rose Gold' }, { color: 'Forest Green' }] },
    { id: 'p-008', sku: 'SKU-CLOT-002', name: 'W by Westside Kurti', description: 'Rayon printed, A-line, regular fit', category: 'Clothing', brand: 'W', price_paise: 119900, cost_price_paise: 59900, mrp_paise: 149900, is_active: true, is_archived: false, stock_quantity: 54, images: [{ id: 'img-8', url: 'https://placehold.co/400x400?text=W+Kurti', is_primary: true }], weight_grams: 250, hsn_code: '6204440', gst_rate: 5, variants: [{ size: 'XS' }, { size: 'S' }, { size: 'M' }, { size: 'L' }, { size: 'XL' }] },
    { id: 'p-009', sku: 'SKU-HOME-002', name: 'Milton Thermosteel Flip Lid Bottle 750ml', description: 'Stainless steel, 18hr hot/24hr cold', category: 'Home', brand: 'Milton', price_paise: 79900, cost_price_paise: 39900, mrp_paise: 99900, is_active: true, is_archived: false, stock_quantity: 3, images: [{ id: 'img-9', url: 'https://placehold.co/400x400?text=Milton+Bottle', is_primary: true }], weight_grams: 380, hsn_code: '7323930', gst_rate: 12, variants: [{ color: 'Black' }, { color: 'Blue' }, { color: 'Silver' }] },
    { id: 'p-010', sku: 'SKU-BEAU-002', name: 'Biotique Bio Honey Gel Face Wash', description: '100ml, deep cleansing, all skin types', category: 'Beauty', brand: 'Biotique', price_paise: 19900, cost_price_paise: 9500, mrp_paise: 24900, is_active: true, is_archived: false, stock_quantity: 120, images: [{ id: 'img-10', url: 'https://placehold.co/400x400?text=Biotique+FaceWash', is_primary: true }], weight_grams: 130, hsn_code: '3401190', gst_rate: 18, variants: [] },
    { id: 'p-011', sku: 'SKU-ELEC-004', name: 'Philips 9W LED Bulb Pack of 10', description: 'Warm white 3000K, B22 base', category: 'Electronics', brand: 'Philips', price_paise: 89900, cost_price_paise: 49900, mrp_paise: 109900, is_active: true, is_archived: false, stock_quantity: 0, images: [{ id: 'img-11', url: 'https://placehold.co/400x400?text=Philips+LED', is_primary: true }], weight_grams: 900, hsn_code: '8543700', gst_rate: 12, variants: [] },
    { id: 'p-012', sku: 'SKU-CLOT-003', name: 'Levi\'s 511 Slim Fit Jeans', description: 'Stretch denim, mid rise, slim fit', category: 'Clothing', brand: "Levi's", price_paise: 299900, cost_price_paise: 159900, mrp_paise: 399900, is_active: true, is_archived: false, stock_quantity: 23, images: [{ id: 'img-12', url: 'https://placehold.co/400x400?text=Levis+511', is_primary: true }], weight_grams: 600, hsn_code: '6203420', gst_rate: 12, variants: [{ size: '28' }, { size: '30' }, { size: '32' }, { size: '34' }, { size: '36' }] },
    { id: 'p-013', sku: 'SKU-HOME-003', name: 'Havells GHWSWBKW015 Geyser 15L', description: '15 litre, 5 star rated, vertical', category: 'Home', brand: 'Havells', price_paise: 799900, cost_price_paise: 499900, mrp_paise: 999900, is_active: true, is_archived: false, stock_quantity: 6, images: [{ id: 'img-13', url: 'https://placehold.co/400x400?text=Havells+Geyser', is_primary: true }], weight_grams: 5400, hsn_code: '8516100', gst_rate: 18, variants: [] },
    { id: 'p-014', sku: 'SKU-BEAU-003', name: 'Forest Essentials Facial Toner Rose', description: '200ml, hydrating rose mist', category: 'Beauty', brand: 'Forest Essentials', price_paise: 149900, cost_price_paise: 79900, mrp_paise: 175000, is_active: true, is_archived: false, stock_quantity: 41, images: [{ id: 'img-14', url: 'https://placehold.co/400x400?text=FE+Toner', is_primary: true }], weight_grams: 240, hsn_code: '3304990', gst_rate: 18, variants: [] },
    { id: 'p-015', sku: 'SKU-BOOK-002', name: 'The Alchemist (Paulo Coelho)', description: 'International bestseller, English', category: 'Books', brand: 'HarperCollins', price_paise: 29900, cost_price_paise: 14900, mrp_paise: 39900, is_active: true, is_archived: false, stock_quantity: 200, images: [{ id: 'img-15', url: 'https://placehold.co/400x400?text=Alchemist', is_primary: true }], weight_grams: 220, hsn_code: '4901990', gst_rate: 0, variants: [] },
    ...[16,17,18,19,20,21,22,23,24,25,26,27,28,29,30].map(n => ({ id: `p-0${n}`, sku: `SKU-GEN-0${n}`, name: `Product ${n}`, description: `Description for product ${n}`, category: ['Electronics','Clothing','Home','Beauty','Books'][n%5], brand: ['Sony','Nike','Bosch','Himalaya','Rupa'][n%5], price_paise: (n*7+3)*4900, cost_price_paise: (n*4+2)*2900, mrp_paise: (n*8+4)*4900, is_active: n%7!==0, is_archived: n%11===0, stock_quantity: n*3, images: [{ id: `img-${n}`, url: `https://placehold.co/400x400?text=Product+${n}`, is_primary: true }], weight_grams: n*50+100, hsn_code: '8518300', gst_rate: [0,5,12,18,28][n%5], variants: [] })),
  ],

  categories: [
    { id: 'cat-1', name: 'Electronics', slug: 'electronics', parent_id: null, is_active: true, product_count: 12 },
    { id: 'cat-2', name: 'Clothing', slug: 'clothing', parent_id: null, is_active: true, product_count: 9 },
    { id: 'cat-3', name: 'Home & Kitchen', slug: 'home-kitchen', parent_id: null, is_active: true, product_count: 7 },
    { id: 'cat-4', name: 'Beauty & Personal Care', slug: 'beauty', parent_id: null, is_active: true, product_count: 6 },
    { id: 'cat-5', name: 'Books', slug: 'books', parent_id: null, is_active: true, product_count: 5 },
    { id: 'cat-6', name: 'Audio', slug: 'audio', parent_id: 'cat-1', is_active: true, product_count: 4 },
    { id: 'cat-7', name: 'Wearables', slug: 'wearables', parent_id: 'cat-1', is_active: true, product_count: 3 },
    { id: 'cat-8', name: 'Men\'s Ethnic Wear', slug: 'mens-ethnic', parent_id: 'cat-2', is_active: true, product_count: 5 },
  ],

  inventory: [
    ...['p-001','p-002','p-003','p-004','p-005','p-006','p-007','p-008','p-009','p-010','p-011','p-012','p-013','p-014','p-015'].flatMap((pid, i) => [
      { id: `inv-${pid}-wh1`, sku: `SKU-${pid.toUpperCase()}`, product_name: `Product ${i+1}`, warehouse_id: 'wh-1', warehouse_name: 'Delhi Central Warehouse', available: Math.max(0,(i+1)*3), reserved: i, in_transit: i%3, damaged: i%5===0?1:0, reorder_point: 10, low_stock_threshold: 5 },
      { id: `inv-${pid}-wh2`, sku: `SKU-${pid.toUpperCase()}`, product_name: `Product ${i+1}`, warehouse_id: 'wh-2', warehouse_name: 'Mumbai Fulfillment Center', available: Math.max(0,(i+2)*2), reserved: i%4, in_transit: i%2, damaged: 0, reorder_point: 8, low_stock_threshold: 4 },
      { id: `inv-${pid}-wh3`, sku: `SKU-${pid.toUpperCase()}`, product_name: `Product ${i+1}`, warehouse_id: 'wh-3', warehouse_name: 'Bengaluru Hub', available: Math.max(0,i*2), reserved: i%3, in_transit: 0, damaged: 0, reorder_point: 6, low_stock_threshold: 3 },
    ]),
  ],

  customers: [
    { id: 'cust-001', name: 'Anita Balachandran', email: 'anita.b@gmail.com', phone: '+919900000001', city: 'Chennai', state: 'Tamil Nadu', total_orders: 14, total_spent_paise: 1489900, loyalty_points: 1489, tier: 'GOLD', is_blocked: false, created_at: '2023-03-12T00:00:00Z' },
    { id: 'cust-002', name: 'Pradeep Shetty', email: 'pradeep.s@gmail.com', phone: '+919900000002', city: 'Mangaluru', state: 'Karnataka', total_orders: 3, total_spent_paise: 289900, loyalty_points: 289, tier: 'BRONZE', is_blocked: false, created_at: '2023-07-20T00:00:00Z' },
    { id: 'cust-003', name: 'Kavya Krishnaswamy', email: 'kavya.k@gmail.com', phone: '+919900000003', city: 'Coimbatore', state: 'Tamil Nadu', total_orders: 22, total_spent_paise: 3299900, loyalty_points: 3299, tier: 'PLATINUM', is_blocked: false, created_at: '2022-11-05T00:00:00Z' },
    { id: 'cust-004', name: 'Dhruv Maheshwari', email: 'dhruv.m@gmail.com', phone: '+919900000004', city: 'Jodhpur', state: 'Rajasthan', total_orders: 7, total_spent_paise: 749900, loyalty_points: 749, tier: 'SILVER', is_blocked: false, created_at: '2023-05-18T00:00:00Z' },
    { id: 'cust-005', name: 'Nandini Ghosh', email: 'nandini.g@gmail.com', phone: '+919900000005', city: 'Kolkata', state: 'West Bengal', total_orders: 1, total_spent_paise: 89900, loyalty_points: 89, tier: 'BRONZE', is_blocked: false, created_at: '2024-01-10T00:00:00Z' },
    { id: 'cust-006', name: 'Subramanian Pillai', email: 'subbu.p@gmail.com', phone: '+919900000006', city: 'Thiruvananthapuram', state: 'Kerala', total_orders: 18, total_spent_paise: 2199900, loyalty_points: 2199, tier: 'GOLD', is_blocked: false, created_at: '2022-09-01T00:00:00Z' },
    { id: 'cust-007', name: 'Rekha Pandey', email: 'rekha.p@gmail.com', phone: '+919900000007', city: 'Varanasi', state: 'Uttar Pradesh', total_orders: 5, total_spent_paise: 399900, loyalty_points: 399, tier: 'BRONZE', is_blocked: true, created_at: '2023-02-14T00:00:00Z' },
    { id: 'cust-008', name: 'Tarun Chaudhary', email: 'tarun.c@gmail.com', phone: '+919900000008', city: 'Chandigarh', state: 'Punjab', total_orders: 11, total_spent_paise: 1149900, loyalty_points: 1149, tier: 'SILVER', is_blocked: false, created_at: '2023-01-25T00:00:00Z' },
    { id: 'cust-009', name: 'Usha Venkatesan', email: 'usha.v@gmail.com', phone: '+919900000009', city: 'Salem', state: 'Tamil Nadu', total_orders: 9, total_spent_paise: 899900, loyalty_points: 899, tier: 'SILVER', is_blocked: false, created_at: '2023-04-08T00:00:00Z' },
    { id: 'cust-010', name: 'Vijay Nath', email: 'vijay.n@gmail.com', phone: '+919900000010', city: 'Patna', state: 'Bihar', total_orders: 2, total_spent_paise: 149900, loyalty_points: 149, tier: 'BRONZE', is_blocked: false, created_at: '2023-12-01T00:00:00Z' },
    ...[11,12,13,14,15,16,17,18,19,20,21,22,23,24,25].map(n => ({ id: `cust-0${n}`, name: `Customer ${n}`, email: `cust${n}@example.com`, phone: `+91990000${String(n).padStart(4,'0')}`, city: ['Mumbai','Delhi','Bengaluru','Hyderabad','Pune'][n%5], state: ['Maharashtra','Delhi','Karnataka','Telangana','Maharashtra'][n%5], total_orders: n%10, total_spent_paise: n*49900, loyalty_points: n*49, tier: ['BRONZE','SILVER','GOLD','PLATINUM'][n%4], is_blocked: false, created_at: `2023-0${(n%9)+1}-15T00:00:00Z` })),
  ],

  warehouses: [
    { id: 'wh-1', name: 'Delhi Central Warehouse', city: 'New Delhi', state: 'Delhi', address: 'Plot 44, Okhla Industrial Area Phase II, New Delhi 110020', is_active: true, total_bins: 240, total_zones: 6 },
    { id: 'wh-2', name: 'Mumbai Fulfillment Center', city: 'Mumbai', state: 'Maharashtra', address: 'Unit 12, Bhiwandi Logistics Park, Bhiwandi, Mumbai 421302', is_active: true, total_bins: 320, total_zones: 8 },
    { id: 'wh-3', name: 'Bengaluru Hub', city: 'Bengaluru', state: 'Karnataka', address: '23 Electronics City Phase 1, Bengaluru 560100', is_active: true, total_bins: 180, total_zones: 5 },
  ],

  carriers: [
    { id: 'car-1', name: 'DTDC', code: 'DTDC', is_active: true, tracking_url: 'https://www.dtdc.in/tracking.asp?awbno={awb}', api_configured: true, avg_delivery_days: 4 },
    { id: 'car-2', name: 'Blue Dart', code: 'BLUEDART', is_active: true, tracking_url: 'https://www.bluedart.com/tracking?awb={awb}', api_configured: true, avg_delivery_days: 2 },
    { id: 'car-3', name: 'Delhivery', code: 'DELHIVERY', is_active: true, tracking_url: 'https://www.delhivery.com/track/package/{awb}', api_configured: true, avg_delivery_days: 3 },
    { id: 'car-4', name: 'Ekart Logistics', code: 'EKART', is_active: true, tracking_url: 'https://ekartlogistics.com/shipmenttrack?awb={awb}', api_configured: true, avg_delivery_days: 4 },
    { id: 'car-5', name: 'Xpressbees', code: 'XPRESSBEES', is_active: true, tracking_url: 'https://www.xpressbees.com/shipment/tracking?awb={awb}', api_configured: false, avg_delivery_days: 3 },
    { id: 'car-6', name: 'Shadowfax', code: 'SHADOWFAX', is_active: true, tracking_url: 'https://tracker.shadowfax.in/?awb={awb}', api_configured: false, avg_delivery_days: 2 },
  ],

  shipments: [
    ...Array.from({length: 30}, (_, i) => ({ id: `shp-${String(i+1).padStart(3,'0')}`, order_id: `ord-0${String(i+1).padStart(2,'0')}`, order_number: `ORD-2024-0${String(i+1).padStart(2,'0')}`, awb_number: `AWB${String(i+1).padStart(3,'0')}9876${i}`, carrier_id: `car-${(i%6)+1}`, carrier_name: ['DTDC','Blue Dart','Delhivery','Ekart','Xpressbees','Shadowfax'][i%6], status: ['PENDING','IN_TRANSIT','DELIVERED','EXCEPTION','IN_TRANSIT','DELIVERED'][i%6], created_at: `2024-01-${String((i%15)+1).padStart(2,'0')}T10:00:00Z`, estimated_delivery: `2024-01-${String(Math.min((i%15)+4,31)).padStart(2,'0')}T18:00:00Z` })),
  ],

  returns: [
    { id: 'ret-001', return_number: 'RET-2024-001', order_id: 'ord-008', order_number: 'ORD-2024-008', customer_name: 'Lalitha Krishnan', reason: 'Product damaged on delivery', status: 'RECEIVED', amount_paise: 119900, created_at: '2024-01-12T10:00:00Z', qc_grade: 'B' },
    { id: 'ret-002', return_number: 'RET-2024-002', order_id: 'ord-017', order_number: 'ORD-2024-017', customer_name: 'Rajan Nambiar', reason: 'Size does not fit', status: 'APPROVED', amount_paise: 179900, created_at: '2024-01-14T11:00:00Z', qc_grade: 'A' },
    { id: 'ret-003', return_number: 'RET-2024-003', order_id: 'ord-005', order_number: 'ORD-2024-005', customer_name: 'Suresh Nadar', reason: 'Received wrong product', status: 'REFUNDED', amount_paise: 34900, created_at: '2024-01-07T09:00:00Z', qc_grade: 'A' },
    ...Array.from({length: 12}, (_, i) => ({ id: `ret-00${i+4}`, return_number: `RET-2024-00${i+4}`, order_id: `ord-0${String(i+10).padStart(2,'0')}`, order_number: `ORD-2024-0${String(i+10).padStart(2,'0')}`, customer_name: `Customer ${i+10}`, reason: ['Defective product','Wrong item','Size issue','Not as described','Changed mind'][i%5], status: ['PENDING','APPROVED','REJECTED','RECEIVED','REFUNDED'][i%5], amount_paise: (i+2)*29900, created_at: `2024-01-${String(i+1).padStart(2,'0')}T10:00:00Z`, qc_grade: ['A','B','C'][i%3] })),
  ],

  vendors: [
    { id: 'ven-001', name: 'Rajesh Agarwal', company_name: 'Agarwal Traders Pvt Ltd', email: 'rajesh@agarwaltraders.com', phone: '+919700000001', city: 'Surat', gstin: '24AAGCA1234B1ZA', kyc_status: 'APPROVED', total_pos: 12, outstanding_paise: 234900, rating: 4.5 },
    { id: 'ven-002', name: 'Meenakshi Sundaram', company_name: 'Sundaram Exports', email: 'ms@sundaramexports.com', phone: '+919700000002', city: 'Tirupur', gstin: '33AACCS5678C1Z2', kyc_status: 'APPROVED', total_pos: 8, outstanding_paise: 0, rating: 4.8 },
    { id: 'ven-003', name: 'Harinder Kochhar', company_name: 'Kochhar Electronics', email: 'hk@kochharelectronics.com', phone: '+919700000003', city: 'Delhi', gstin: '07AABCK2345D1Z3', kyc_status: 'PENDING', total_pos: 0, outstanding_paise: 0, rating: 0 },
    ...Array.from({length: 7}, (_, i) => ({ id: `ven-00${i+4}`, name: `Vendor ${i+4}`, company_name: `Company ${i+4} Pvt Ltd`, email: `vendor${i+4}@example.com`, phone: `+91970000000${i+4}`, city: ['Mumbai','Chennai','Hyderabad','Bengaluru','Kolkata','Ahmedabad','Jaipur'][i], gstin: `29AABCV${String(i+4).padStart(4,'0')}E1Z${i}`, kyc_status: ['APPROVED','PENDING','REJECTED'][i%3], total_pos: i*2, outstanding_paise: i*49900, rating: 3.5+i*0.1 })),
  ],

  purchaseOrders: [
    ...Array.from({length: 20}, (_, i) => ({ id: `po-0${String(i+1).padStart(2,'0')}`, po_number: `PO-2024-0${String(i+1).padStart(2,'0')}`, vendor_id: `ven-00${(i%5)+1}`, vendor_name: ['Agarwal Traders','Sundaram Exports','Kochhar Electronics','Company 4','Company 5'][i%5], status: ['DRAFT','SENT','APPROVED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED'][i%6], total_paise: (i+2)*149900, created_at: `2024-01-${String((i%20)+1).padStart(2,'0')}T09:00:00Z`, expected_delivery: `2024-02-${String((i%20)+1).padStart(2,'0')}T00:00:00Z`, line_items: [{ sku: `SKU-P-00${(i%10)+1}`, name: `Product ${(i%10)+1}`, qty: (i%5)+2, unit_price_paise: (i+1)*14900 }] })),
  ],

  b2bAccounts: [
    { id: 'b2b-001', company_name: 'TechMart India Pvt Ltd', gstin: '29AABCT1234F1Z5', contact_name: 'Sunil Mathur', email: 'sunil@techmart.in', phone: '+918800000001', credit_limit_paise: 50000000, outstanding_paise: 12300000, tier: 'ENTERPRISE', kyc_status: 'APPROVED' },
    { id: 'b2b-002', company_name: 'Fashion Hub Retail', gstin: '27AABCF5678G1Z9', contact_name: 'Natasha Kapoor', email: 'natasha@fashionhub.com', phone: '+918800000002', credit_limit_paise: 20000000, outstanding_paise: 4500000, tier: 'PREMIUM', kyc_status: 'APPROVED' },
    ...Array.from({length: 6}, (_, i) => ({ id: `b2b-00${i+3}`, company_name: `B2B Company ${i+3}`, gstin: `29AABC${String.fromCharCode(65+i)}${String(i+3).padStart(4,'0')}H1Z${i}`, contact_name: `Contact ${i+3}`, email: `b2b${i+3}@example.com`, phone: `+91880000000${i+3}`, credit_limit_paise: (i+1)*10000000, outstanding_paise: i*2000000, tier: ['STANDARD','PREMIUM','ENTERPRISE'][i%3], kyc_status: ['APPROVED','PENDING'][i%2] })),
  ],

  b2bQuotes: [
    ...Array.from({length: 12}, (_, i) => ({ id: `q-0${String(i+1).padStart(2,'0')}`, quote_number: `QT-2024-0${String(i+1).padStart(2,'0')}`, b2b_account_name: ['TechMart India','Fashion Hub Retail','B2B Company 3','B2B Company 4','B2B Company 5'][i%5], status: ['DRAFT','SENT','ACCEPTED','REJECTED','EXPIRED'][i%5], total_paise: (i+2)*299900, created_at: `2024-01-${String(i+1).padStart(2,'0')}T10:00:00Z`, valid_until: `2024-02-${String(i+1).padStart(2,'0')}T23:59:59Z` })),
  ],

  financeStats: { revenue_today_paise: 458900, revenue_mtd_paise: 12847300, revenue_ytd_paise: 98234500, orders_today: 23, pending_orders: 8, avg_order_value_paise: 189500, cod_outstanding_paise: 234500, pending_invoices: 12 },

  invoices: [
    ...Array.from({length: 20}, (_, i) => ({ id: `inv-0${String(i+1).padStart(2,'0')}`, invoice_number: `INV-2024-0${String(i+1).padStart(2,'0')}`, order_number: `ORD-2024-0${String(i+1).padStart(2,'0')}`, customer_name: `Customer ${i+1}`, amount_paise: (i+2)*49900, gst_amount_paise: Math.round((i+2)*49900*0.18), status: ['PENDING','PAID','OVERDUE','CANCELLED'][i%4], due_date: `2024-02-${String(i+1).padStart(2,'0')}T00:00:00Z`, created_at: `2024-01-${String(i+1).padStart(2,'0')}T09:00:00Z` })),
  ],

  taxRules: [
    { id: 'tax-1', name: 'Electronics GST 18%', hsn_code: '8517', tax_rate: 18, state: null, is_default: true },
    { id: 'tax-2', name: 'Clothing GST 5%', hsn_code: '6205', tax_rate: 5, state: null, is_default: false },
    { id: 'tax-3', name: 'Books Exempt', hsn_code: '4901', tax_rate: 0, state: null, is_default: false },
    { id: 'tax-4', name: 'Home Appliances 12%', hsn_code: '8516', tax_rate: 12, state: null, is_default: false },
    { id: 'tax-5', name: 'Luxury Goods 28%', hsn_code: '7113', tax_rate: 28, state: 'Maharashtra', is_default: false },
  ],

  platformSettlements: [
    ...Array.from({length: 10}, (_, i) => ({ id: `settle-0${i+1}`, platform: ['AMAZON','FLIPKART','SHOPIFY'][i%3], settlement_date: `2024-01-${String((i+1)*2).padStart(2,'0')}T00:00:00Z`, amount_paise: (i+3)*149900, status: ['PENDING','COMPLETED'][i%2], transaction_count: (i+1)*5 })),
  ],

  posSessions: [
    { id: 'sess-001', session_number: 'POS-SESSION-001', terminal_id: 'TERM-01', cashier_name: 'Vikram Patel', status: 'CLOSED', opening_balance_paise: 1000000, closing_balance_paise: 1580000, total_sales_paise: 580000, started_at: '2024-01-14T09:00:00Z', ended_at: '2024-01-14T21:00:00Z' },
    { id: 'sess-002', session_number: 'POS-SESSION-002', terminal_id: 'TERM-02', cashier_name: 'Sunita Rao', status: 'OPEN', opening_balance_paise: 1000000, closing_balance_paise: null, total_sales_paise: 234500, started_at: '2024-01-15T09:00:00Z', ended_at: null },
    ...Array.from({length: 3}, (_, i) => ({ id: `sess-00${i+3}`, session_number: `POS-SESSION-00${i+3}`, terminal_id: `TERM-0${(i%2)+1}`, cashier_name: ['Rohit Kumar','Deepak Singh','Amit Joshi'][i], status: 'CLOSED', opening_balance_paise: 1000000, closing_balance_paise: 1200000+i*100000, total_sales_paise: 200000+i*100000, started_at: `2024-01-${String(10+i).padStart(2,'0')}T09:00:00Z`, ended_at: `2024-01-${String(10+i).padStart(2,'0')}T21:00:00Z` })),
  ],

  posSales: [
    ...Array.from({length: 20}, (_, i) => ({ id: `sale-0${String(i+1).padStart(2,'0')}`, sale_number: `POS-SALE-0${String(i+1).padStart(2,'0')}`, session_id: i < 12 ? 'sess-001' : 'sess-002', items: [{ sku: `SKU-P-00${(i%10)+1}`, name: `Product ${(i%10)+1}`, qty: (i%3)+1, price_paise: (i+1)*9900 }], total_paise: (i+1)*9900*((i%3)+1), payment_method: ['CASH','CARD','UPI'][i%3], cashier_name: i < 12 ? 'Vikram Patel' : 'Sunita Rao', created_at: `2024-01-${i<12?'14':'15'}T${String((i%10)+9).padStart(2,'0')}:${String(i*5%60).padStart(2,'0')}:00Z` })),
  ],

  warrantyRecords: [
    ...Array.from({length: 15}, (_, i) => ({ id: `warr-0${String(i+1).padStart(2,'0')}`, product_name: ['boAt Headphone','Realme Phone','Prestige Cooktop','Noise Smartwatch','Havells Geyser'][i%5], customer_name: `Customer ${i+1}`, order_number: `ORD-2024-0${String(i+1).padStart(2,'0')}`, serial_number: `SN${String(i+1).padStart(6,'0')}`, purchase_date: `2023-0${(i%9)+1}-15T00:00:00Z`, expiry_date: `202${5+i%2}-0${(i%9)+1}-15T00:00:00Z`, status: ['ACTIVE','EXPIRED','CLAIMED'][i%3] })),
  ],

  warrantyClaims: [
    ...Array.from({length: 8}, (_, i) => ({ id: `claim-0${i+1}`, warranty_record_id: `warr-0${String(i+1).padStart(2,'0')}`, product_name: ['boAt Headphone','Realme Phone','Prestige Cooktop','Noise Smartwatch'][i%4], customer_name: `Customer ${i+1}`, issue_type: ['Physical damage','Software issue','Battery issue','Screen issue','Overheating'][i%5], status: ['PENDING','APPROVED','REJECTED','RESOLVED'][i%4], created_at: `2024-01-${String(i+1).padStart(2,'0')}T10:00:00Z` })),
  ],

  promotionCoupons: [
    { id: 'coup-1', code: 'NEXUS10', name: '10% Off on all orders', discount_type: 'PERCENT', discount_value: 10, min_order_paise: 49900, usage_count: 234, usage_limit: 1000, is_active: true, valid_until: '2024-03-31T23:59:59Z' },
    { id: 'coup-2', code: 'FLAT200', name: 'Flat ₹200 off', discount_type: 'FLAT', discount_value: 20000, min_order_paise: 99900, usage_count: 89, usage_limit: 500, is_active: true, valid_until: '2024-02-29T23:59:59Z' },
    { id: 'coup-3', code: 'WELCOME20', name: '20% for new users', discount_type: 'PERCENT', discount_value: 20, min_order_paise: 0, usage_count: 445, usage_limit: 2000, is_active: true, valid_until: '2024-06-30T23:59:59Z' },
    ...Array.from({length: 7}, (_, i) => ({ id: `coup-${i+4}`, code: `SAVE${(i+1)*5}`, name: `Save ${(i+1)*5}% offer`, discount_type: i%2===0?'PERCENT':'FLAT', discount_value: i%2===0?(i+1)*5:(i+1)*10000, min_order_paise: (i+1)*19900, usage_count: i*30, usage_limit: (i+1)*100, is_active: i%3!==0, valid_until: `2024-0${(i%9)+4}-30T23:59:59Z` })),
  ],

  engagementCampaigns: [
    { id: 'camp-1', name: 'Republic Day Sale Blast', type: 'EMAIL', status: 'SENT', target_segment: 'All Customers', sent_count: 12500, open_rate: 28.4, click_rate: 6.2, scheduled_at: '2024-01-24T08:00:00Z' },
    { id: 'camp-2', name: 'Diwali Wishlist Reminder', type: 'WHATSAPP', status: 'SENT', target_segment: 'Gold & Platinum', sent_count: 2340, open_rate: 72.1, click_rate: 18.9, scheduled_at: '2023-11-12T10:00:00Z' },
    { id: 'camp-3', name: 'Abandoned Cart SMS', type: 'SMS', status: 'SCHEDULED', target_segment: 'Cart Abandoners', sent_count: 0, open_rate: 0, click_rate: 0, scheduled_at: '2024-01-20T14:00:00Z' },
    ...Array.from({length: 5}, (_, i) => ({ id: `camp-${i+4}`, name: `Campaign ${i+4}`, type: ['EMAIL','SMS','WHATSAPP','PUSH'][i%4], status: ['DRAFT','SCHEDULED','SENT','PAUSED'][i%4], target_segment: ['All','New Users','VIP','Inactive'][i%4], sent_count: i*1000, open_rate: i*5.5, click_rate: i*1.2, scheduled_at: `2024-01-${String(i+10).padStart(2,'0')}T10:00:00Z` })),
  ],

  loyaltyPrograms: [
    { id: 'lp-1', name: 'Nexus Rewards', is_active: true, points_per_rupee: 1, redemption_rate: 0.25, total_members: 8420 },
    { id: 'lp-2', name: 'Nexus Elite', is_active: false, points_per_rupee: 2, redemption_rate: 0.5, total_members: 0 },
  ],

  tickets: [
    ...Array.from({length: 20}, (_, i) => ({ id: `tkt-0${String(i+1).padStart(2,'0')}`, ticket_number: `TKT-2024-0${String(i+1).padStart(2,'0')}`, subject: ['Order not delivered','Wrong product received','Refund not processed','Damaged product','Tracking not updating','Payment failed','Cancellation request','Invoice issue'][i%8], customer_name: `Customer ${i+1}`, channel: ['EMAIL','CHAT','PHONE','WHATSAPP'][i%4], priority: ['LOW','MEDIUM','HIGH','CRITICAL'][i%4], status: ['OPEN','IN_PROGRESS','RESOLVED','CLOSED'][i%4], assigned_to: ['Vikram Patel','Sunita Rao','Deepak Singh','Rohit Kumar'][i%4], created_at: `2024-01-${String((i%15)+1).padStart(2,'0')}T${String((i%12)+8).padStart(2,'0')}:00:00Z`, sla_due: `2024-01-${String(Math.min((i%15)+2,15)).padStart(2,'0')}T${String((i%12)+8).padStart(2,'0')}:00:00Z` })),
  ],

  workflowRules: [
    { id: 'wfr-1', name: 'Auto-confirm prepaid orders', trigger_event: 'ORDER_CREATED', is_active: true, conditions_count: 2, actions_count: 1, execution_count: 1234 },
    { id: 'wfr-2', name: 'Flag high-value COD orders', trigger_event: 'ORDER_CREATED', is_active: true, conditions_count: 1, actions_count: 2, execution_count: 456 },
    { id: 'wfr-3', name: 'Auto-assign carrier by pincode', trigger_event: 'ORDER_PACKED', is_active: true, conditions_count: 3, actions_count: 1, execution_count: 890 },
    { id: 'wfr-4', name: 'SLA breach alert', trigger_event: 'SHIPMENT_DELAYED', is_active: true, conditions_count: 1, actions_count: 3, execution_count: 23 },
    { id: 'wfr-5', name: 'Low stock reorder trigger', trigger_event: 'STOCK_UPDATED', is_active: true, conditions_count: 2, actions_count: 1, execution_count: 78 },
    { id: 'wfr-6', name: 'Return auto-approval (value < ₹500)', trigger_event: 'RETURN_REQUESTED', is_active: false, conditions_count: 2, actions_count: 2, execution_count: 0 },
    { id: 'wfr-7', name: 'Customer tier upgrade', trigger_event: 'ORDER_DELIVERED', is_active: true, conditions_count: 1, actions_count: 1, execution_count: 345 },
    { id: 'wfr-8', name: 'Abandoned cart nudge', trigger_event: 'CART_ABANDONED', is_active: true, conditions_count: 1, actions_count: 2, execution_count: 567 },
  ],

  flowDefinitions: [
    { id: 'flow-1', name: 'Standard Order Flow', is_active: true, is_published: true, version: 3, statuses_count: 9, order_count: 4512 },
    { id: 'flow-2', name: 'B2B Order Flow', is_active: true, is_published: true, version: 2, statuses_count: 11, order_count: 234 },
    { id: 'flow-3', name: 'Quick Commerce Flow', is_active: true, is_published: false, version: 1, statuses_count: 6, order_count: 0 },
    { id: 'flow-4', name: 'Return & Refund Flow', is_active: true, is_published: true, version: 4, statuses_count: 7, order_count: 189 },
  ],

  apiKeys: [
    { id: 'ak-1', name: 'Production API Key', key_prefix: 'nxk_live_aBcDeFgHiJ', scopes: ['orders:read','orders:write','inventory:read'], created_at: '2024-01-01T00:00:00Z', last_used_at: '2024-01-15T09:30:00Z', is_active: true },
    { id: 'ak-2', name: 'Shopify Integration', key_prefix: 'nxk_live_KlMnOpQrSt', scopes: ['orders:read','products:read','products:write'], created_at: '2024-01-05T00:00:00Z', last_used_at: '2024-01-15T08:00:00Z', is_active: true },
    { id: 'ak-3', name: 'Test Key', key_prefix: 'nxk_test_UvWxYz1234', scopes: ['*'], created_at: '2024-01-10T00:00:00Z', last_used_at: null, is_active: false },
  ],

  webhooks: [
    { id: 'wh-wk-1', url: 'https://hooks.myshopify.com/nexus/orders', name: 'Shopify Order Sync', events: ['order.created','order.updated','order.cancelled'], is_active: true, secret_prefix: 'whsec_aB...', created_at: '2024-01-03T00:00:00Z' },
    { id: 'wh-wk-2', url: 'https://app.shiprocket.in/api/webhooks/nexus', name: 'Shiprocket Tracking', events: ['shipment.status_changed'], is_active: true, secret_prefix: 'whsec_cD...', created_at: '2024-01-05T00:00:00Z' },
    { id: 'wh-wk-3', url: 'https://analytics.nexusoms.com/events', name: 'Analytics Sink', events: ['order.delivered','return.completed'], is_active: true, secret_prefix: 'whsec_eF...', created_at: '2024-01-07T00:00:00Z' },
    { id: 'wh-wk-4', url: 'https://erp.nexusdemo.in/webhooks/oms', name: 'ERP Sync', events: ['invoice.created','payment.received'], is_active: false, secret_prefix: 'whsec_gH...', created_at: '2024-01-10T00:00:00Z' },
  ],

  notifications: {
    templates: [
      { id: 'nt-1', name: 'Order Confirmation', channel: 'EMAIL', event_type: 'ORDER_CONFIRMED', subject: 'Your order {{order_number}} is confirmed!', is_active: true },
      { id: 'nt-2', name: 'Shipment Dispatch SMS', channel: 'SMS', event_type: 'ORDER_SHIPPED', subject: 'Your order {{order_number}} has been shipped. Track: {{tracking_link}}', is_active: true },
      { id: 'nt-3', name: 'Delivery Confirmation WhatsApp', channel: 'WHATSAPP', event_type: 'ORDER_DELIVERED', subject: 'Your order {{order_number}} has been delivered!', is_active: true },
      { id: 'nt-4', name: 'Return Approved Email', channel: 'EMAIL', event_type: 'RETURN_APPROVED', subject: 'Return for {{order_number}} approved — refund in 5–7 days', is_active: true },
      { id: 'nt-5', name: 'OTP for Login', channel: 'SMS', event_type: 'USER_OTP', subject: '{{otp}} is your Nexus OTP. Do not share.', is_active: true },
      ...Array.from({length: 5}, (_, i) => ({ id: `nt-${i+6}`, name: `Template ${i+6}`, channel: ['EMAIL','SMS','WHATSAPP'][i%3], event_type: `EVENT_TYPE_${i+6}`, subject: `Subject for template ${i+6}`, is_active: i%2===0 })),
    ],
  },

  featureFlags: [
    { id: 'ff-1', key: 'ENABLE_QUICK_COMMERCE', name: 'Quick Commerce Module', is_enabled: true, description: 'Enable 30-min delivery via dark stores' },
    { id: 'ff-2', key: 'ENABLE_B2B_PORTAL', name: 'B2B Self-Service Portal', is_enabled: true, description: 'Allow B2B customers to place orders directly' },
    { id: 'ff-3', key: 'ENABLE_AI_ROUTING', name: 'AI Carrier Routing', is_enabled: false, description: 'Use ML model for optimal carrier selection' },
    { id: 'ff-4', key: 'ENABLE_ONDC', name: 'ONDC Integration', is_enabled: true, description: 'List products on ONDC network' },
    { id: 'ff-5', key: 'ENABLE_POS_MODULE', name: 'Point of Sale', is_enabled: true, description: 'In-store POS terminal support' },
    { id: 'ff-6', key: 'ENABLE_WARRANTY_MODULE', name: 'Warranty Management', is_enabled: true, description: 'Track product warranties and claims' },
    { id: 'ff-7', key: 'ENABLE_MULTI_CURRENCY', name: 'Multi-Currency Support', is_enabled: false, description: 'Accept payments in USD, AED, etc.' },
    { id: 'ff-8', key: 'ENABLE_LOYALTY_V2', name: 'Loyalty Program V2', is_enabled: false, description: 'New tiered loyalty engine' },
  ],

  skuMappings: [
    ...Array.from({length: 15}, (_, i) => ({ id: `skumap-0${String(i+1).padStart(2,'0')}`, internal_sku: `SKU-P-0${String(i+1).padStart(2,'0')}`, platform_sku: `PLT-${['AMZ','FLK','SHP','MEE'][i%4]}-${String(i+1).padStart(5,'0')}`, platform: ['AMAZON','FLIPKART','SHOPIFY','MEESHO'][i%4], status: ['ACTIVE','PENDING','ERROR'][i%3], last_synced: `2024-01-15T${String((i%12)+6).padStart(2,'0')}:00:00Z` })),
  ],

  channelHealth: {
    amazon: { name: 'Amazon', status: 'HEALTHY', last_sync: '2024-01-15T09:00:00Z', orders_pending: 3, products_synced: 28 },
    flipkart: { name: 'Flipkart', status: 'HEALTHY', last_sync: '2024-01-15T08:45:00Z', orders_pending: 5, products_synced: 24 },
    shopify: { name: 'Shopify', status: 'WARNING', last_sync: '2024-01-15T06:00:00Z', orders_pending: 1, products_synced: 30 },
    meesho: { name: 'Meesho', status: 'HEALTHY', last_sync: '2024-01-15T09:10:00Z', orders_pending: 0, products_synced: 15 },
    website: { name: 'Website', status: 'ERROR', last_sync: '2024-01-14T22:00:00Z', orders_pending: 0, products_synced: 0 },
  },

  erpConnections: [
    { id: 'erp-1', erp_type: 'TALLY', status: 'CONNECTED', last_sync: '2024-01-15T10:30:00Z' },
    { id: 'erp-2', erp_type: 'ZOHO', status: 'DISCONNECTED', last_sync: '2024-01-10T09:00:00Z' },
  ],

  fastCommerceZones: [
    { id: 'fcz-1', name: 'South Delhi Zone', city: 'New Delhi', radius_km: 8, is_active: true, dark_store_count: 2 },
    { id: 'fcz-2', name: 'Andheri Zone', city: 'Mumbai', radius_km: 6, is_active: true, dark_store_count: 1 },
    { id: 'fcz-3', name: 'Koramangala Zone', city: 'Bengaluru', radius_km: 5, is_active: true, dark_store_count: 1 },
    { id: 'fcz-4', name: 'Banjara Hills Zone', city: 'Hyderabad', radius_km: 7, is_active: false, dark_store_count: 0 },
    { id: 'fcz-5', name: 'Anna Nagar Zone', city: 'Chennai', radius_km: 6, is_active: true, dark_store_count: 0 },
  ],

  darkStores: [
    { id: 'ds-1', name: 'Delhi South Dark Store', address: 'B-12 Saket Industrial Area, New Delhi 110017', city: 'New Delhi', is_active: true, zone_id: 'fcz-1', current_orders: 7 },
    { id: 'ds-2', name: 'Delhi Lajpat Dark Store', address: 'Lajpat Nagar-II Market, New Delhi 110024', city: 'New Delhi', is_active: true, zone_id: 'fcz-1', current_orders: 3 },
    { id: 'ds-3', name: 'Mumbai Andheri Dark Store', address: 'MIDC Andheri East, Mumbai 400093', city: 'Mumbai', is_active: true, zone_id: 'fcz-2', current_orders: 12 },
    { id: 'ds-4', name: 'Bengaluru Koramangala Dark Store', address: '80 Feet Road, Koramangala, Bengaluru 560034', city: 'Bengaluru', is_active: true, zone_id: 'fcz-3', current_orders: 5 },
  ],

  pickTasks: [
    ...Array.from({length: 10}, (_, i) => ({ id: `pick-0${String(i+1).padStart(2,'0')}`, task_number: `PICK-2024-0${String(i+1).padStart(2,'0')}`, order_number: `ORD-2024-0${String(i+1).padStart(2,'0')}`, warehouse_name: ['Delhi Central Warehouse','Mumbai Fulfillment Center','Bengaluru Hub'][i%3], status: ['PENDING','IN_PROGRESS','COMPLETED'][i%3], assigned_to: ['Rohit Kumar','Deepak Singh','Sanjay Trivedi'][i%3], items_count: (i%4)+1, priority: ['LOW','NORMAL','HIGH','URGENT'][i%4] })),
  ],

  cycleCounts: [
    { id: 'cc-1', count_number: 'CC-2024-001', warehouse_name: 'Delhi Central Warehouse', status: 'COMPLETED', items_counted: 120, discrepancies: 3 },
    { id: 'cc-2', count_number: 'CC-2024-002', warehouse_name: 'Mumbai Fulfillment Center', status: 'IN_PROGRESS', items_counted: 45, discrepancies: 1 },
    { id: 'cc-3', count_number: 'CC-2024-003', warehouse_name: 'Bengaluru Hub', status: 'PENDING', items_counted: 0, discrepancies: 0 },
    { id: 'cc-4', count_number: 'CC-2024-004', warehouse_name: 'Delhi Central Warehouse', status: 'COMPLETED', items_counted: 80, discrepancies: 0 },
    { id: 'cc-5', count_number: 'CC-2024-005', warehouse_name: 'Mumbai Fulfillment Center', status: 'COMPLETED', items_counted: 200, discrepancies: 7 },
  ],

  dashboardStats: {
    revenue_today_paise: 458900,
    orders_today: 23,
    pending_orders: 8,
    sla_at_risk: 3,
    low_stock_items: 7,
    open_tickets: 12,
    pending_returns: 5,
    active_shipments: 18,
    revenue_trend: [312000, 489000, 401000, 567000, 423000, 398000, 458900],
    channel_breakdown: [{ channel: 'Amazon', orders: 42 }, { channel: 'Flipkart', orders: 31 }, { channel: 'Shopify', orders: 28 }, { channel: 'Website', orders: 15 }, { channel: 'Manual', orders: 8 }],
    top_products: [{ sku: 'SKU-ELEC-001', name: 'boAt Rockerz 450', sales: 34 }, { sku: 'SKU-ELEC-002', name: 'Realme Narzo 60 5G', sales: 28 }, { sku: 'SKU-BEAU-001', name: 'Mamaearth Vitamin C Serum', sales: 22 }, { sku: 'SKU-CLOT-001', name: 'Manyavar Kurta Set', sales: 19 }, { sku: 'SKU-HOME-001', name: 'Prestige Induction Cooktop', sales: 15 }],
  },

  integrations: {
    tally: { connected: true, server_url: 'http://localhost:9000', company: 'Nexus Demo Co', last_sync: '2024-01-15T10:30:00Z', sync_mode: 'DAILY' },
    payments: {
      razorpay: { connected: true, key_id: 'rzp_test_XXXXXXXXXXXX', test_mode: true },
      payu: { connected: false },
      phonepe: { connected: true, merchant_id: 'NEXUSDEMO', test_mode: true },
    },
    whatsapp: { connected: true, provider: 'WATI', phone_number: '+919876543210', api_key: 'wati_test_xxxxxxxxxxxx' },
    ondc: { connected: true, subscriber_id: 'nexus.demo.ondcstore.in', env: 'STAGING' },
  },
};

export default mockData;
