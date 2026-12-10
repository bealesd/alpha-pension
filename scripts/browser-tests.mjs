import { spawn } from 'node:child_process';
import httpServer from 'http-server';

const pages = ['tests/test-runner.html', 'tests/test-runner-ui.html'];

const server = httpServer.createServer({ root: '.', cache: -1, showDir: false });
await new Promise((resolve, reject) => {
    server.server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
});
const { port } = server.server.address();

/**
 * Runs the js-test-browser CLI for one page. Uses async spawn so the in-process
 * server keeps answering the browser's requests while the CLI runs.
 * @param {string} url
 * @returns {Promise<number>} the CLI exit code (2 if it could not be started)
 */
function runCli(url) {
    return new Promise((resolve) => {
        const child = spawn('npm', ['exec', '--no', '--', 'js-test-browser', url], {
            stdio: 'inherit',
            shell: process.platform === 'win32',
        });
        child.on('error', () => resolve(2));
        child.on('close', (code) => resolve(code ?? 2));
    });
}

let exitCode = 0;
try {
    for (const page of pages) {
        const url = `http://127.0.0.1:${port}/${page}`;
        console.error(`Running ${url}`);
        exitCode = Math.max(exitCode, await runCli(url));
    }
} finally {
    server.close();
}
process.exitCode = exitCode;