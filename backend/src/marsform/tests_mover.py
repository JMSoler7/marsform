"""Mover una máquina de una obra a otra, en una sola petición. Ver `views.assign_machine`."""

from .tests import ColonyTests


class MoveMachineTests(ColonyTests):
    def open_two(self):
        a, b = self.free_frontier(2)
        for x, y in (a, b):
            self.assertNotIn('error', self.post('operations/start/', x=x, y=y))
        return a, b

    def on_site(self, cell):
        return self.player.obras_de_conquista().get(
            parcel__x=cell[0], parcel__y=cell[1]).units.count()

    def move(self, soldier, source, target):
        return self.post('operations/assign/', x=target[0], y=target[1], soldier=soldier.pk,
                         **{'from': {'x': source[0], 'y': source[1]}})

    def test_each_opening_takes_one_machine_so_two_works_fit(self):
        a, b = self.open_two()
        self.assertEqual((self.on_site(a), self.on_site(b)), (1, 1))

    def test_a_machine_leaves_one_work_and_joins_the_other(self):
        a, b = self.open_two()
        soldier = self.player.soldiers()[0]

        answer = self.move(soldier, a, b)

        self.assertNotIn('error', answer)
        self.assertEqual((self.on_site(a), self.on_site(b)), (0, 2))
        self.assertEqual(soldier.busy_count, 2)

    def test_nothing_moves_if_the_source_has_none(self):
        a, b = self.open_two()
        soldier = self.player.soldiers()[0]
        self.move(soldier, a, b)

        self.assertIn('error', self.move(soldier, a, b))
        self.assertIn('error', self.move(soldier, b, b))
        self.assertEqual((self.on_site(a), self.on_site(b)), (0, 2))
