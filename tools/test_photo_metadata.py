"""Check share previews directly from published HTML, without running JavaScript."""
from html.parser import HTMLParser
import json
import unittest

import generate_photo_routes as routes


class Head(HTMLParser):
    def __init__(self, document):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.canonical = []
        self.bases = []
        self.title = ''
        self.in_title = False
        self.feed(document)

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == 'meta':
            key = attributes.get('property') or attributes.get('name')
            if key:
                self.meta.setdefault(key, []).append(attributes.get('content'))
        elif tag == 'link' and attributes.get('rel') == 'canonical':
            self.canonical.append(attributes.get('href'))
        elif tag == 'base':
            self.bases.append(attributes.get('href'))
        elif tag == 'title':
            self.in_title = True

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


class PhotoMetadataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.photos = json.loads(routes.MANIFEST.read_text(encoding='utf-8'))
        cls.template = (routes.GALLERY / 'index.html').read_text(encoding='utf-8')

    def assert_preview(self, document, photo):
        head = Head(document)
        image = routes.ORIGIN + '/fotografia/share/' + photo['id'] + '.jpg'
        url = routes.ORIGIN + '/fotografia/' + str(photo['number'])
        title = photo['location'] + ' — Ramon Gilabert'
        description = f"{photo['location']} · {photo['latitude']:.6f}, {photo['longitude']:.6f} · {photo['lens']}"
        dimensions = routes.jpeg_dimensions(routes.GALLERY / 'share' / (photo['id'] + '.jpg'))
        self.assertEqual(head.bases, ['/fotografia/'])
        self.assertEqual(head.canonical, [url])
        self.assertEqual(head.title, title)
        for key, expected in {
            'description': description,
            'og:url': url,
            'og:title': title,
            'og:description': description,
            'og:image': image,
            'og:image:type': 'image/jpeg',
            'og:image:width': str(dimensions[0]),
            'og:image:height': str(dimensions[1]),
            'og:image:alt': description,
            'twitter:card': 'summary_large_image',
            'twitter:title': title,
            'twitter:description': description,
            'twitter:image': image,
            'twitter:image:alt': description,
        }.items():
            self.assertEqual(head.meta.get(key), [expected], key)

    def test_every_published_photo_has_its_own_static_preview(self):
        urls = set()
        for photo in self.photos:
            with self.subTest(number=photo['number'], id=photo['id']):
                document = (routes.GALLERY / str(photo['number']) / 'index.html').read_text(encoding='utf-8')
                self.assert_preview(document, photo)
                self.assertEqual(document.split('<body', 1)[1], self.template.split('<body', 1)[1],
                                 'Photo metadata must preserve the complete gallery and lightbox.')
                image = Head(document).meta['og:image'][0]
                self.assertNotIn(image, urls, 'Each permanent URL must show its own photograph.')
                urls.add(image)
                self.assertEqual(routes.jpeg_dimensions(routes.GALLERY / 'share' / (photo['id'] + '.jpg')),
                                 (1280, round(photo['height'] / photo['width'] * 1280)),
                                 'The share image retains the source photograph\'s dimensions and aspect ratio.')

    def test_titles_and_descriptions_escape_html_without_losing_text(self):
        photo = {**self.photos[0], 'location': 'Harbor & "Bay" <North>',
                 'lens': 'Lens "A" & maker\'s mark <50mm>'}
        document = routes.route_document(self.template, photo)
        self.assert_preview(document, photo)
        self.assertIn('Harbor &amp; &quot;Bay&quot; &lt;North&gt;', document)
        self.assertIn('Lens &quot;A&quot; &amp; maker&#x27;s mark &lt;50mm&gt;', document)

    def test_gallery_keeps_its_own_large_preview(self):
        head = Head(self.template)
        image = routes.ORIGIN + '/fotografia/share/gallery.jpg'
        self.assertEqual(head.canonical, [routes.ORIGIN + '/fotografia/'])
        self.assertEqual(head.meta['og:url'], [routes.ORIGIN + '/fotografia/'])
        self.assertEqual(head.meta['og:image'], [image])
        self.assertEqual(head.meta['twitter:image'], [image])
        gallery_alt = ('Valley Gallery, Naoshima · 34.447899, 133.989434 · Summicron-M 90mm f/2 | '
                       'Hiroshi Sugimoto Gallery, Naoshima · 34.448607, 133.993964 · Summicron-M 90mm f/2')
        self.assertEqual(head.meta['og:image:alt'], [gallery_alt])
        self.assertEqual(head.meta['twitter:image:alt'], [gallery_alt])
        self.assertEqual(head.meta['og:description'], ['Freezing time. Photographs from travels and experiences.'])
        self.assertEqual(head.meta['twitter:card'], ['summary_large_image'])
        self.assertEqual(head.meta['og:image:width'], ['1200'])
        self.assertEqual(head.meta['og:image:height'], ['630'])
        self.assertEqual(routes.jpeg_dimensions(routes.GALLERY / 'share/gallery.jpg'), (1200, 630))


if __name__ == '__main__':
    unittest.main()
