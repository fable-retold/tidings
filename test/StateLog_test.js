const Chai = require('chai');
const Expect = Chai.expect;

const libStateLog = require('../source/behaviors/renderBehaviors/stateLog.js');

const buildState = () =>
{
	const tmpCalls = [];
	const tmpRecorder = (pLevel) => (pMessage, pPayload) => tmpCalls.push({ Level: pLevel, Message: pMessage, Payload: pPayload });

	return (
		{
			Calls: tmpCalls,
			Manifest:
			{
				Log: [],
				Metadata:
				{
					GUIDReportDescription: 'e1f2a3b4',
					Type: 'assetladen',
					Renderer: 'pdf',
				},
			},
			Fable:
			{
				log:
				{
					info: tmpRecorder('info'),
					warn: tmpRecorder('warn'),
					error: tmpRecorder('error'),
					fatal: tmpRecorder('fatal'),
				},
			},
		});
};

suite
(
	'Tidings stateLog',
	() =>
	{
		suite
		(
			'Log levels',
			() =>
			{
				test
				(
					'logs at info when no error is passed',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Collecting assets...');
						Expect(tmpState.Calls.length).to.equal(1);
						Expect(tmpState.Calls[0].Level).to.equal('info');
					}
				);

				test
				(
					'logs at error when an Error object is passed',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Broken', new Error('Kaboom'));
						Expect(tmpState.Calls[0].Level).to.equal('error');
						Expect(tmpState.Calls[0].Payload.Error).to.equal('Kaboom');
						Expect(tmpState.Calls[0].Payload.Stack).to.be.a('string');
					}
				);

				test
				(
					'treats a boolean true as "log this as an error"',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Legacy error flag', true);
						Expect(tmpState.Calls[0].Level).to.equal('error');
					}
				);

				test
				(
					'honors an explicit level over the error-derived default',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Template path does not exist', new Error('ENOENT'), 'warn');
						Expect(tmpState.Calls[0].Level).to.equal('warn');
						Expect(tmpState.Calls[0].Payload.Error).to.equal('ENOENT');
					}
				);

				test
				(
					'honors an explicit info level with no error',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'STDOUT: all good', false, 'info');
						Expect(tmpState.Calls[0].Level).to.equal('info');
						Expect(tmpState.Calls[0].Payload).to.equal(undefined);
					}
				);

				test
				(
					'falls back to error for a level the logger does not have, rather than throwing',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Misspelled level', false, 'warning');
						Expect(tmpState.Calls[0].Level).to.equal('error');
					}
				);
			}
		);

		suite
		(
			'Report identity',
			() =>
			{
				test
				(
					'attaches the report identity to non-info entries',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Broken', new Error('Kaboom'));
						Expect(tmpState.Calls[0].Payload.Report.GUIDReportDescription).to.equal('e1f2a3b4');
						Expect(tmpState.Calls[0].Payload.Report.Type).to.equal('assetladen');
						Expect(tmpState.Calls[0].Payload.Report.Renderer).to.equal('pdf');
					}
				);

				test
				(
					'keeps the report identity out of the message, so alert de-duplication keys stay stable',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'Broken', new Error('Kaboom'));
						Expect(tmpState.Calls[0].Message).to.equal('Broken');
					}
				);
			}
		);

		suite
		(
			'Manifest log',
			() =>
			{
				test
				(
					'records every entry on the manifest regardless of level',
					() =>
					{
						const tmpState = buildState();
						libStateLog(tmpState, 'One');
						libStateLog(tmpState, 'Two', new Error('Kaboom'));
						libStateLog(tmpState, 'Three', false, 'warn');
						Expect(tmpState.Manifest.Log.length).to.equal(3);
					}
				);
			}
		);
	}
);
