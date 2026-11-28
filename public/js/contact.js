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

function decode(letters) {
  return letters.replace(/[a-zA-Z]/g, function(c) {
    return String.fromCharCode((c <= 'Z' ? 90 : 122)
      >= (c = c.charCodeAt(0) + 13) ? c : c - 26);
  });
}
