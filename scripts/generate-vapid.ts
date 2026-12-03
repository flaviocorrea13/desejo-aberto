import webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();

console.log('# Cole no seu .env (e nas variáveis do Coolify):\n');
console.log(`VAPID_PUBLIC_KEY="${keys.publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${keys.privateKey}"`);
console.log('VAPID_SUBJECT="mailto:contato@seudominio.com"');
console.log('\n# A chave pública também é exposta ao navegador em GET /api/push/key.');
