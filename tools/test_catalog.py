import json
from pathlib import Path
import tempfile
import unittest
import serve


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.original = serve.MANIFEST, serve.STATE
        serve.MANIFEST = Path(self.directory.name) / 'photos.json'
        serve.STATE = Path(self.directory.name) / 'backups'
        self.photos = [{'id': 'one', 'camera': '', 'source': 'original', 'src': 'images/one.webp'},
                       {'id': 'two', 'camera': 'Leica M11', 'location': 'Japan'}]
        serve.MANIFEST.write_text(json.dumps(self.photos))
        self.initial = serve.snapshot()

    def tearDown(self):
        serve.MANIFEST, serve.STATE = self.original
        self.directory.cleanup()

    def save(self, changes, revision=None):
        return serve.save_changes({'revision': revision or self.initial['revision'], 'changes': changes})

    def test_bulk_save_preserves_other_metadata_and_backup(self):
        result = self.save([{'id': 'one', 'camera': 'Leica M11', 'lens': 'APO 90', 'locationDescription': 'Near the harbor'},
                            {'id': 'two', 'lens': 'APO 90'}])
        self.assertEqual(result['photos'][0]['source'], 'original')
        self.assertEqual(result['photos'][0]['src'], 'images/one.webp')
        self.assertEqual(result['photos'][1]['location'], 'Japan')
        self.assertEqual(result['photos'][1]['lens'], 'APO 90')
        self.assertEqual(json.loads(next(serve.STATE.glob('photos-*.json')).read_text()), self.photos)
        self.assertNotEqual(result['revision'], self.initial['revision'])

    def test_validation_is_atomic(self):
        for invalid in ({'longitude': 200, 'latitude': 30}, {'latitude': 35}, {'latitude': float('nan'), 'longitude': 20}, {'src': '/changed'}, {'metadataReviewed': 'true'}):
            with self.subTest(invalid=invalid):
                with self.assertRaises(ValueError):
                    self.save([{'id': 'one', 'camera': 'Changed'}, {'id': 'two', **invalid}])
                self.assertEqual(serve.snapshot(), self.initial)

    def test_stale_revision_does_not_overwrite_newer_edit(self):
        saved = self.save([{'id': 'one', 'camera': 'Leica M11'}])
        with self.assertRaises(RuntimeError):
            self.save([{'id': 'one', 'camera': 'Wrong'}])
        self.assertEqual(serve.snapshot(), saved)

    def test_zero_coordinates_are_valid(self):
        result = self.save([{'id': 'one', 'latitude': 0, 'longitude': 0, 'coordinateAccuracy': 'exact'}])
        self.assertEqual(result['photos'][0]['latitude'], 0)
        self.assertEqual(result['photos'][0]['coordinateAccuracy'], 'exact')

    def test_coordinates_can_be_cleared_together(self):
        saved = self.save([{'id': 'one', 'latitude': 34, 'longitude': 134}])
        cleared = self.save([{'id': 'one', 'latitude': None, 'longitude': None}], saved['revision'])
        self.assertIsNone(cleared['photos'][0]['latitude'])
        self.assertIsNone(cleared['photos'][0]['longitude'])

    def test_duplicate_or_unknown_photo_is_rejected(self):
        for changes in ([{'id': 'missing', 'camera': 'Test'}], [{'id': 'one'}, {'id': 'one'}]):
            with self.assertRaises(ValueError):
                self.save(changes)
        self.assertEqual(serve.snapshot(), self.initial)


if __name__ == '__main__':
    unittest.main()
