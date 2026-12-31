import { readdir } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = resolve(repositoryRoot, 'data');
const requiredFields = ['publisher', 'publication', 'reference', 'vintage'];

async function findDataFiles(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const nestedFiles = await Promise.all(entries.map(async entry => {
        const entryPath = resolve(directory, entry.name);
        if (entry.isDirectory()) return findDataFiles(entryPath);
        return entry.isFile() && entry.name.endsWith('.js') ? [entryPath] : [];
    }));

    return nestedFiles.flat();
}

const files = (await findDataFiles(dataRoot)).sort();
const errors = [];

for (const file of files) {
    const displayPath = relative(repositoryRoot, file).replaceAll('\\', '/');

    try {
        const dataModule = await import(pathToFileURL(file).href);
        const metadata = dataModule.provenance;

        if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
            errors.push(`${displayPath}: missing named provenance export.`);
            continue;
        }

        for (const field of requiredFields) {
            if (typeof metadata[field] !== 'string' || metadata[field].trim() === '') {
                errors.push(`${displayPath}: provenance.${field} must be a non-empty string.`);
            }
        }

        const purchaseFactors = /^data\/factors\/alpha-added-pension-by-(periodical|lump-sum)-contribution-factors-for-npa-/.test(displayPath);
        if ((purchaseFactors || metadata.selfFactorBasis !== undefined) && !['male', 'unisex'].includes(metadata.selfFactorBasis)) {
            errors.push(`${displayPath}: provenance.selfFactorBasis must be "male" or "unisex".`);
        }

        if (metadata.sourceUrl !== undefined) {
            try {
                const url = new URL(metadata.sourceUrl);
                if (url.protocol !== 'https:' && url.protocol !== 'http:') {
                    errors.push(`${displayPath}: provenance.sourceUrl must use HTTP or HTTPS.`);
                }
            } catch {
                errors.push(`${displayPath}: provenance.sourceUrl must be a valid absolute URL.`);
            }
        }

        if (metadata.effectiveFrom !== undefined) {
            const effectiveDate = typeof metadata.effectiveFrom === 'string'
                ? new Date(`${metadata.effectiveFrom}T00:00:00Z`)
                : null;
            if (!effectiveDate || Number.isNaN(effectiveDate.getTime()) || effectiveDate.toISOString().slice(0, 10) !== metadata.effectiveFrom) {
                errors.push(`${displayPath}: provenance.effectiveFrom must be a valid YYYY-MM-DD date.`);
            }
        }
    } catch (error) {
        errors.push(`${displayPath}: could not load module (${error.message}).`);
    }
}

if (files.length === 0) errors.push('No JavaScript data files were found under data/.');

if (errors.length > 0) {
    console.error('Data provenance check failed:');
    errors.forEach(error => console.error(`- ${error}`));
    process.exitCode = 1;
} else {
    console.log(`Data provenance verified for ${files.length} datasets.`);
}