import { emitKeypressEvents } from 'node:readline';
import { isAbsolute, join } from 'node:path';
import { ownerAuth } from './owner-auth.mjs';

if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Use an interactive terminal to set the Studio passphrase.');
if (!process.env.KARIMI_DATA_DIR || !isAbsolute(process.env.KARIMI_DATA_DIR)) throw new Error('Set KARIMI_DATA_DIR.');
emitKeypressEvents(process.stdin);

function hiddenInput(prompt) {
  process.stdout.write(prompt);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  let password = '';
  return new Promise((resolve,reject) => {
    function handle(character,key) {
      if (key?.name==='return' || key?.name==='enter' || key?.ctrl && key.name==='c') {
        process.stdin.off('keypress',handle);
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write('\n');
        if (key.ctrl) reject(new Error('Passphrase setup cancelled.'));
        else resolve(password);
      } else if (key?.name==='backspace') password = [...password].slice(0,-1).join('');
      else if (character && !key?.ctrl && !key?.meta && !/[\u0000-\u001f\u007f]/.test(character)) password += character;
    }
    process.stdin.on('keypress',handle);
  });
}

const auth = ownerAuth(join(process.env.KARIMI_DATA_DIR,'studio-auth.sqlite'),process.env.KARIMI_OWNER_EMAIL);
try {
  const password = await hiddenInput('Studio passphrase (14–128 characters): ');
  const confirmation = await hiddenInput('Confirm passphrase: ');
  if (password!==confirmation) throw new Error('Passphrases do not match.');
  await auth.setPassword(password,{rotate:process.argv.includes('--rotate')});
  console.log('Studio sign-in is ready.');
} finally {
  auth.close();
}
