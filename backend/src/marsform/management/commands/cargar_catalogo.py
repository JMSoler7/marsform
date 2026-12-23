from django.core.management.base import BaseCommand, CommandError

from ... import catalogo


class Command(BaseCommand):
    help = 'Carga en la base el catálogo de edificios y chasis de marsform/catalogo/'

    def handle(self, *args, **options):
        try:
            chasis, edificios = catalogo.cargar()
        except catalogo.CatalogoError as error:
            raise CommandError(str(error)) from error
        self.stdout.write(f'Catálogo cargado: {chasis} chasis y {edificios} edificios.')
