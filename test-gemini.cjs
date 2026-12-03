const fs = require('fs');

const env = fs.readFileSync('.env', 'utf8');
const match = env.match(/^GEMINI_API_KEY=(.*)$/m);

if (!match) {
  console.log('GEMINI_API_KEY was not found.');
  process.exit(1);
}

const key = match[1].trim().replace(/^["']|["']$/g, '');

fetch('https://generativelanguage.googleapis.com/v1beta/models', {
  headers: { 'x-goog-api-key': key }
})
  .then(async response => {
    console.log('HTTP status:', response.status);
    const data = await response.json();
    console.log('Google response:', JSON.stringify(data, null, 2));
  })
  .catch(error => console.log('Connection error:', error.message));