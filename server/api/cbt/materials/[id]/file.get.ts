import fs from 'node:fs/promises';
import path from 'node:path';
import CbtMaterial from '~/server/models/CbtMaterial';
import { sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const material = await CbtMaterial.findById(id).lean();
		if (!material || !material.fileName) {
			return sendApiError(event, 404, 'not_found', 'File materi tidak ditemukan');
		}

		// Strict path confinement inside Soal CPNS directory
		const archiveRoot = path.resolve(process.cwd(), 'Soal CPNS');
		const safeName = path.basename(material.fileName);
		const targetPath = path.resolve(archiveRoot, safeName);
		if (!targetPath.startsWith(archiveRoot + path.sep)) {
			return sendApiError(event, 403, 'forbidden', 'Akses path tidak valid');
		}

		const buf = await fs.readFile(targetPath);
		setHeader(event, 'Content-Type', 'application/pdf');
		setHeader(event, 'Content-Disposition', `inline; filename="${safeName}"`);
		return buf;
	} catch {
		return sendApiError(event, 404, 'not_found', 'Berkas PDF sumber tidak tersedia di disk');
	}
});
