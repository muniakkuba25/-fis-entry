/**
 * Entry form website: email a filled entry form (PDF), or a Compare your runs video, to the address someone typed
 * on the page.
 *
 * To update it (the Web app URL stays the same): replace all the code with this file → Save →
 * Deploy → Manage deployments → pencil (Edit) → Version: New version → Deploy.
 *
 * Set up (once), in the Google account the emails should come from:
 *   1. script.google.com → New project → delete the code there → paste this whole file → Save.
 *   2. Deploy → New deployment → gear icon → Web app.
 *      Execute as: Me.  Who has access: Anyone.  → Deploy.
 *   3. Allow access. Google warns that it hasn't verified the app (it is your own script):
 *      Advanced → Go to (project name) → Allow.
 *   4. Copy the Web app URL (https://script.google.com/macros/s/…/exec) and put it in the website.
 *
 * Emails are sent with MailApp from this Google account. A free Gmail account can send to about
 * 100 people a day; the limits below keep well under that and stop anyone from misusing it.
 */
var SITE = 'https://muniakkuba25.github.io/-fis-entry/';
var MAX_PER_DAY = 80;          // all emails in one day
var MAX_PER_ADDRESS = 10;      // emails to the same address in one day
var MAX_FILES = 4;             // PDFs in one email
var MAX_BYTES = 3 * 1024 * 1024;
var MAX_VIDEO_BYTES = 12 * 1024 * 1024;   // one video per email (an email can carry 25 MB of attachments)

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var to = String(req.to || '').trim();
    if (to.length > 200 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[A-Za-z]{2,}$/.test(to)) return reply({ ok: false, error: 'email' });
    var files = Array.isArray(req.files) ? req.files : [];
    if (!files.length) return reply({ ok: false, error: 'nofile' });
    var video = req.kind === 'video';
    if (files.length > (video ? 1 : MAX_FILES)) return reply({ ok: false, error: 'size' });

    var blobs = [], total = 0, title = '';
    if (video) {
      title = String(req.title || '').replace(/[\r\n\t<>]+/g, ' ').trim().slice(0, 120);
      var b64 = String(files[0].data || '');
      if (b64.length > Math.ceil(MAX_VIDEO_BYTES / 3) * 4 + 8) return reply({ ok: false, error: 'size' });
      req = null; files[0].data = null;               // let the text go: only the video stays in memory
      var vb = Utilities.base64Decode(b64); b64 = null;
      if (vb.length > MAX_VIDEO_BYTES) return reply({ ok: false, error: 'size' });
      // only videos: MP4 / MOV have "ftyp" at byte 4, WebM starts with 1A 45 DF A3
      var mp4 = vb.length > 12 && vb[4] === 102 && vb[5] === 116 && vb[6] === 121 && vb[7] === 112;
      var webm = vb.length > 4 && (vb[0] & 255) === 0x1A && (vb[1] & 255) === 0x45 && (vb[2] & 255) === 0xDF && (vb[3] & 255) === 0xA3;
      if (!mp4 && !webm) return reply({ ok: false, error: 'video' });
      var vname = String(files[0].name || 'Runs compared').replace(/[\\\/:*?"<>|\r\n\t]+/g, '-').replace(/\.(mp4|mov|webm)$/i, '').slice(0, 90) + (mp4 ? '.mp4' : '.webm');
      blobs.push(Utilities.newBlob(vb, mp4 ? 'video/mp4' : 'video/webm', vname));
      vb = null;
    }
    for (var i = 0; !video && i < files.length; i++) {
      var bytes = Utilities.base64Decode(String(files[i].data || ''));
      total += bytes.length;
      if (total > MAX_BYTES) return reply({ ok: false, error: 'size' });
      // only PDFs: they start with "%PDF"
      if (bytes.length < 5 || bytes[0] !== 37 || bytes[1] !== 80 || bytes[2] !== 68 || bytes[3] !== 70) return reply({ ok: false, error: 'pdf' });
      var name = String(files[i].name || 'Entry.pdf').replace(/[\\\/:*?"<>|\r\n\t]+/g, '-').slice(0, 90);
      if (!/\.pdf$/i.test(name)) name += '.pdf';
      blobs.push(Utilities.newBlob(bytes, 'application/pdf', name));
    }

    // daily limits (only a short fingerprint of each address is kept, for one day)
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var props = PropertiesService.getScriptProperties();
      var day = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
      var key = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, to.toLowerCase())).slice(0, 16);
      var counts = JSON.parse(props.getProperty('counts') || '{}');
      if (counts.day !== day) counts = { day: day, all: 0, by: {} };
      if (counts.all >= MAX_PER_DAY || MailApp.getRemainingDailyQuota() < 1) return reply({ ok: false, error: 'busy' });
      if ((counts.by[key] || 0) >= MAX_PER_ADDRESS) return reply({ ok: false, error: 'limit' });
      counts.all++;
      counts.by[key] = (counts.by[key] || 0) + 1;
      props.setProperty('counts', JSON.stringify(counts));
    } finally {
      lock.releaseLock();
    }

    if (video) {
      MailApp.sendEmail({
        to: to,
        subject: 'Runs compared' + (title ? ' – ' + title : ''),
        name: 'Compare your runs',
        body: 'Hello,\n\n' +
          'Here is the video comparing ' + (title || 'the two runs') + ' (attached), made on ' + SITE + 'compare/\n\n' +
          'You got this email because this address was typed on the Compare your runs page. If that wasn\'t you, you can ignore it.',
        attachments: blobs
      });
      return reply({ ok: true });
    }

    var race = String(req.race || '').replace(/[\r\n\t<>]+/g, ' ').trim().slice(0, 140);
    var many = blobs.length > 1;
    MailApp.sendEmail({
      to: to,
      subject: 'Entry form' + (race ? ' – ' + race : ''),
      name: 'Race entry form',
      body: 'Hello,\n\n' +
        'Here ' + (many ? 'are your entry forms' : 'is your entry form') + (race ? ' for ' + race : '') + (many ? ' (PDFs attached)' : ' (PDF attached)') + ', filled in on ' + SITE + '\n\n' +
        'Check ' + (many ? 'them' : 'it') + ', then send ' + (many ? 'them' : 'it') + ' to the organizer.\n\n' +
        'You got this email because this address was typed on the entry form website. If that wasn\'t you, you can ignore it.',
      attachments: blobs
    });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: 'server' });
  }
}

// Opening the Web app URL in a browser shows {"ok":true,"ready":true,"video":true}: the sender is switched on,
// and takes videos too.
function doGet() {
  return reply({ ok: true, ready: true, video: true });
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
// (end of the code: if this line is missing after pasting, nothing else is)
