const youtubedl = require('youtube-dl-exec');

const url = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'; // "Me at the zoo" - short video
const subprocess = youtubedl.exec(url, {
    format: 'best',
    output: 'test.%(ext)s'
});

console.log('Started subprocess');

subprocess.stdout.on('data', (data) => {
    console.log(`STDOUT: ${data.toString()}`);
});

subprocess.stderr.on('data', (data) => {
    console.log(`STDERR: ${data.toString()}`);
});

subprocess.on('close', (code) => {
    console.log(`Finished with code ${code}`);
});
