// The original contact encoding, kept local instead of loading legacy globals.
export function encryptCorreu(name) {
  document.querySelectorAll('.' + name).forEach(function(email) {
    email.addEventListener('click', function() {
      const letter = decode('znvygb:enzba@tvynoreg.qrfvta');
      const subject = decode('Lb!');
      window.location.href = letter + '?subject=' + subject;
    });
  });
}

export function printPurchaseURL(photo, details) {
  const listing = ['Photograph ' + photo.number, ...details,
    'https://gilabert.design/fotografia/' + photo.number].filter(Boolean).join('\r\n');
  const subject = 'Purchase Print — ' + (photo.location || 'Photograph ' + photo.number);
  const body = "I'd like to purchase this print.\r\n\r\n" + listing;
  return decode('znvygb:enzba@tvynoreg.qrfvta') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}

function decode(letters) {
  return letters.replace(/[a-zA-Z]/g, function(c) {
    return String.fromCharCode((c <= 'Z' ? 90 : 122)
      >= (c = c.charCodeAt(0) + 13) ? c : c - 26);
  });
}
