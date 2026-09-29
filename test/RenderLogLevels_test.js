const Chai = require('chai');
const Expect = Chai.expect;

const libOS = require('os');
const libPath = require('path');

const libStateLog = require('../source/behaviors/renderBehaviors/stateLog.js');
const libRasterizeCommandLine = require('../source/behaviors/renderRasterizers/rasterizeCommandLine.js');
const libExplodeTemplateFiles = require('../source/behaviors/renderBehaviors/explodeTemplateFiles.js');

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
				Templates: [],
				Metadata:
				{
					GUIDReportDescription: 'e1f2a3b4',
					Type: 'assetladen',
					Renderer: 'pdf',
					Locations:
					{
						Stage: libOS.tmpdir(),
						Renderer: libOS.tmpdir(),
					},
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
				Tidings:
				{
					libraries: { Async: require('async') },
				},
			},
			Behaviors:
			{
				stateLog: libStateLog,
				parseReportPath: (pPath) => pPath,
			},
		});
};

const levelsOf = (pState) => pState.Calls.map((pCall) => pCall.Level);

suite
(
	'Render log levels',
	() =>
	{
		suite
		(
			'CommandLine rasterizer',
			() =>
			{
				test
				(
					'logs the stdout of a successful command at info',
					(fDone) =>
					{
						const tmpState = buildState();
						libRasterizeCommandLine({ Command: 'echo "3 rows written"' }, tmpState,
							() =>
							{
								Expect(levelsOf(tmpState)).to.deep.equal([ 'info' ]);
								Expect(tmpState.Calls[0].Message).to.contain('3 rows written');
								fDone();
							});
					}
				);

				test
				(
					'logs the stderr of a successful command at warn',
					(fDone) =>
					{
						const tmpState = buildState();
						libRasterizeCommandLine({ Command: 'echo "deprecated flag" 1>&2' }, tmpState,
							() =>
							{
								Expect(levelsOf(tmpState)).to.deep.equal([ 'warn' ]);
								fDone();
							});
					}
				);

				test
				(
					'logs nothing for empty output',
					(fDone) =>
					{
						const tmpState = buildState();
						libRasterizeCommandLine({ Command: 'true' }, tmpState,
							() =>
							{
								Expect(tmpState.Calls.length).to.equal(0);
								fDone();
							});
					}
				);

				test
				(
					'logs the failure and all of its output at error when the command exits non-zero',
					(fDone) =>
					{
						const tmpState = buildState();
						libRasterizeCommandLine({ Command: 'echo "partial"; echo "disk full" 1>&2; exit 1' }, tmpState,
							() =>
							{
								Expect(levelsOf(tmpState)).to.deep.equal([ 'error', 'error', 'error' ]);
								fDone();
							});
					}
				);
			}
		);

		suite
		(
			'Template scanning',
			() =>
			{
				test
				(
					'logs a missing renderer folder once, at warn',
					(fDone) =>
					{
						const tmpState = buildState();
						const tmpMissingPath = libPath.join(libOS.tmpdir(), `tidings-missing-renderer-${process.pid}`);
						tmpState.Manifest.Templates.push({ Path: tmpMissingPath, Recursive: true });
						libExplodeTemplateFiles(tmpState,
							() =>
							{
								const tmpNonInfo = tmpState.Calls.filter((pCall) => pCall.Level !== 'info');
								Expect(tmpNonInfo.length).to.equal(1);
								Expect(tmpNonInfo[0].Level).to.equal('warn');
								Expect(tmpNonInfo[0].Message).to.contain('does not exist');
								fDone();
							});
					}
				);
			}
		);
	}
);
