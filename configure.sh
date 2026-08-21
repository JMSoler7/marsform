# We use short options due to compatibility with MacOS
_UID=$(id -u)
_GID=$(id -g)

cat <<EOF > .env
_UID=$_UID
_GID=$_GID
EOF

cat <<EOF > backend/.env
PYTHONPATH=./src
PYTHONBREAKPOINT=pudb.set_trace
PYTHONDEVMODE=1

DJANGO_SECRET_KEY=$(head -c 16 /dev/urandom | base64)
DJANGO_SETTINGS_MODULE=marsform.settings.development
DJANGO_DEBUG=False
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1

DJANGO_SUPERUSER_USERNAME=admin
DJANGO_SUPERUSER_PASSWORD=admin
DJANGO_SUPERUSER_EMAIL=admin@example.com

# Folder with static files on production
# To populate use: python manage.py collectstatic
DJANGO_STATIC_ROOT=/app/staticfiles
DJANGO_MEDIA_ROOT=/app/media

DJANGO_DATA_UPLOAD_MAX_NUMBER_FIELDS=10000

# DB Configuration
DB_ENGINE=django.db.backends.postgresql
DB_NAME=docker
DB_PASSWD=docker
DB_USER=docker
DB_HOST=db
DB_PORT=5432

# Mail Server Configuration
DJANGO_EMAIL_HOST=smtp
DJANGO_EMAIL_HOST_USER=test
DJANGO_EMAIL_HOST_PASSWORD=test
DJANGO_EMAIL_PORT=1025

EOF
