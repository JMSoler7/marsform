FROM python:3.11

ARG UID=1000
ARG GID=1000
ARG APPDIR=/app
ENV PIPENV_VENV_IN_PROJECT=1
ENV PIPENV_SHELL=bash

RUN true \
    && groupadd app \
        --gid $GID \
    && useradd app \
        --gid $GID \
        --uid $UID \
        --create-home \
        --home-dir $APPDIR

RUN apt-get update && apt-get install --assume-yes \
    gettext

RUN pip install --upgrade \
    pip \
    pipenv

USER app
WORKDIR $APPDIR
EXPOSE 8000
CMD pipenv run django-admin runserver 0.0.0.0:8000
