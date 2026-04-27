import psycopg2
conn = psycopg2.connect(dbname='nexus', user='nexus', password='nexusdev', host='localhost')
conn.autocommit = True
cur = conn.cursor()
cur.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='test_nexus' AND pid <> pg_backend_pid()")
cur.execute('DROP DATABASE IF EXISTS test_nexus')
print('dropped')
