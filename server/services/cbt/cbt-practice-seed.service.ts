import CbtPackage from '~/server/models/CbtPackage';
import CbtQuestion from '~/server/models/CbtQuestion';
import { CPNS_2026_PRACTICE_SETS } from '~/server/data/cbt-cpns-2026';

export async function ensureCbt2026PracticeSetsSeeded(): Promise<void> {
	for (const set of CPNS_2026_PRACTICE_SETS) {
		const sourceFileHash = `CPNS26:${set.code}`;
		const [existingPackage, existingQuestionCount] = await Promise.all([
			CbtPackage.findOne({ code: set.code }).select('questionIds').lean(),
			CbtQuestion.countDocuments({ sourceFileHash }),
		]);

		if (
			existingPackage?.questionIds?.length === set.questions.length &&
			existingQuestionCount === set.questions.length
		) {
			continue;
		}

		const questions = [];
		for (const [index, question] of set.questions.entries()) {
			const saved = await CbtQuestion.findOneAndUpdate(
				{ sourceFileHash, questionNumber: index + 1 },
				{
					$set: {
						...question,
						program: 'Persiapan CPNS 2026',
						sourceFileHash,
						questionNumber: index + 1,
						status: 'PUBLISHED',
						pointsCorrect: 5,
						pointsWrong: 0,
					},
				},
				{ upsert: true, new: true, setDefaultsOnInsert: true },
			).select('_id');
			if (saved) questions.push(saved._id);
		}

		await CbtPackage.findOneAndUpdate(
			{ code: set.code },
			{
				$set: {
					title: set.title,
					program: 'Persiapan CPNS 2026',
					description: set.description,
					timerMode: 'GLOBAL_POOL',
					durationSeconds: set.durationSeconds,
					sections: [
						{ name: 'Tes Wawasan Kebangsaan', subtest: 'TWK' },
						{ name: 'Tes Intelegensi Umum', subtest: 'TIU' },
						{ name: 'Tes Karakteristik Pribadi', subtest: 'TKP' },
					],
					passingGrades: {},
					questionIds: questions,
					antiCheatMaxViolations: 3,
					isPublished: true,
				},
			},
			{ upsert: true, new: true, setDefaultsOnInsert: true },
		);
	}
}
