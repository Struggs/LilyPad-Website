import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const sourceDirectory = new URL('../data/ourairports/', import.meta.url);
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const readJson = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

export function readCsv(bytes, required) {
    const input = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const rows = [];
    let row = [], value = '', quoted = false;
    for (let i = 0; i < input.length; i++) {
        const char = input[i];
        if (char === '"') {
            if (quoted && input[i + 1] === '"') {
                value += '"';
                i++;
            } else {
                quoted = !quoted;
            }
        } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
            row.push(value);
            value = '';
            if (char !== ',') {
                if (char === '\r' && input[i + 1] === '\n') i++;
                if (row.some(Boolean)) rows.push(row);
                row = [];
            }
        } else {
            value += char;
        }
    }
    if (quoted) throw Error('Unclosed CSV field');
    if (row.length || value) rows.push([...row, value]);
    const header = rows.shift() ?? [];
    if (new Set(header).size !== header.length || required.some(name => !header.includes(name))) {
        throw Error('Missing or duplicate CSV columns');
    }
    return rows.map((fields, index) => {
        if (fields.length !== header.length) throw Error(`CSV record ${index + 1} has the wrong width`);
        return Object.fromEntries(header.map((name, i) => [name, fields[i].trim()]));
    });
}

// The initial pipeline is deliberately restricted to the disposable local database.
// No URL, credentials or remotely selected Docker context are accepted.
export function localSql(sql) {
    const docker = process.platform === 'win32'
        ? `${process.env.LOCALAPPDATA}/Programs/DockerDesktop/resources/bin/docker.exe`
        : 'docker';
    return execFileSync(docker, [
        '--context', 'desktop-linux', 'exec', '-i', 'supabase_db_WebsiteBuild',
        'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres',
        '-d', 'lilypad_catalog_verify'
    ], { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

export function sqlJson(value) {
    const json = JSON.stringify(value);
    let tag = '$catalog$';
    while (json.includes(tag)) tag = tag.replace(/\$$/, '_$');
    return tag + json + tag;
}
