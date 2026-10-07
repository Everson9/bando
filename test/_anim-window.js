// A separate Electron process with one animated window titled "janela-teste-live": Windows does
// not let an app capture its own windows, so test/sfu-live.js (WINDOW=1) shares this one instead.
// Commands on stdin, one per line: "size W H", "min", "restore", "quit".
const { app, BrowserWindow, screen } = require('electron');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.whenReady().then(() => {
  const other = screen.getAllDisplays().find((d) => d.id !== screen.getPrimaryDisplay().id);
  const o = other ? other.bounds : { x: 0, y: 0 };
  const w = new BrowserWindow({ x: o.x + 200, y: o.y + 200, width: 1037, height: 611, title: 'janela-teste-live', show: false, webPreferences: { backgroundThrottling: false } });
  w.once('ready-to-show', () => { w.showInactive(); process.stdout.write('ready\n'); });
  w.on('page-title-updated', (e) => e.preventDefault());
  w.loadURL('data:text/html,' + encodeURIComponent('<title>janela-teste-live</title><body style="margin:0;background:#123;overflow:hidden"><canvas id=c width=1600 height=1000></canvas><script>const x=c.getContext("2d");let t=0;(function f(){t++;for(let i=0;i<30;i++){x.fillStyle="hsl("+((t*4+i*12)%360)+",80%,50%)";x.fillRect((i*55+t*6)%1600,0,55,1000);}x.fillStyle="#fff";x.font="bold 120px sans-serif";x.fillText(t,500,500);requestAnimationFrame(f)})()</script></body>'));
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const [cmd, a, b] = buf.slice(0, i).trim().split(' ');
      buf = buf.slice(i + 1);
      if (cmd === 'size') w.setSize(+a, +b);
      if (cmd === 'min') w.minimize();
      if (cmd === 'restore') { w.restore(); w.showInactive(); }
      if (cmd === 'quit') app.quit();
    }
  });
});
