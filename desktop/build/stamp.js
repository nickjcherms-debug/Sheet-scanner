// Write icon and version details into the Windows executable (no Wine needed).
const ResEdit = require('resedit'), fs = require('fs'), path = require('path');
const pkg = require('../package.json');
const exe = path.join(__dirname, '..', 'dist', 'win-unpacked', 'Sheet Scanner.exe');
const data = fs.readFileSync(exe);
const ex = ResEdit.NtExecutable.from(data, { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(ex);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const gid = groups.length ? groups[0].id : 1, lang = groups.length ? groups[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, ico.icons.map(i => i.data));
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
const v = pkg.version.split('.').map(Number);
vi.setFileVersion(v[0], v[1], v[2], 0, 1033); vi.setProductVersion(v[0], v[1], v[2], 0, 1033);
vi.setStringValues({ lang: 1033, codepage: 1200 }, { FileDescription: 'Sheet Scanner', ProductName: 'Sheet Scanner', CompanyName: pkg.author, LegalCopyright: `Copyright 2026 ${pkg.author}`, OriginalFilename: 'Sheet Scanner.exe', InternalName: 'Sheet Scanner' });
vi.outputToResourceEntries(res.entries);
res.outputResource(ex);
fs.writeFileSync(exe, Buffer.from(ex.generate()));
console.log('stamped', exe);
