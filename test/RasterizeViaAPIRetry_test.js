const Chai = require('chai');
const Expect = Chai.expect;

const libFS = require('fs');
const libHTTP = require('http');
const libOS = require('os');
const libPath = require('path');

const libRasterizeViaAPI = require('../source/behaviors/renderRasterizers/rasterizeViaAPI.js');

/**
 * Rasterize against a local server that answers each request with the next status in the list.
 *
 * @param {number[]} pStatuses - The status codes to answer with, in order; the last one repeats
 * @param {object} pRequestOptions - Extra options for the rasterizer's request
 * @param {(pError: Error|null, pRequestCount: number, pOutput: string) => void} fCallback
 */
const rasterizeAgainst = (pStatuses, pRequestOptions, fCallback) =>
{
	let tmpRequestCount = 0;
	const tmpStage = libFS.mkdtempSync(libPath.join(libOS.tmpdir(), 'tidings-viaapi-')) + libPath.sep;
	const tmpServer = libHTTP.createServer((pRequest, pResponse) =>
	{
		const tmpStatus = pStatuses[Math.min(tmpRequestCount, pStatuses.length - 1)];
		tmpRequestCount++;
		pResponse.writeHead(tmpStatus, { 'Retry-After': '0.01', 'Connection': 'close' });
		pResponse.end(`status ${tmpStatus}`);
	});
	tmpServer.listen(0, '127.0.0.1', () =>
	{
		const tmpState =
		{
			Manifest: { Metadata: { Locations: { Stage: tmpStage } } },
			Scratch: { ViaAPIRequest: Object.assign({ url: `http://127.0.0.1:${tmpServer.address().port}/`, method: 'POST' }, pRequestOptions) },
			Behaviors: { stateLog: () => {} },
		};
		libRasterizeViaAPI({ Output: 'output.pdf' }, tmpState, (pError) =>
		{
			// Long enough for a retry that should not happen to arrive
			setTimeout(() =>
			{
				const tmpOutput = libFS.readFileSync(`${tmpStage}output.pdf`, 'utf8');
				tmpServer.close();
				libFS.rmSync(tmpStage, { recursive: true });
				fCallback(pError, tmpRequestCount, tmpOutput);
			}, 100);
		});
	});
};

suite
(
	'ViaAPI rasterizer retries',
	() =>
	{
		test
		(
			'a 504 fails straight away without a retry',
			(fDone) =>
			{
				rasterizeAgainst([ 504 ], {}, (pError, pRequestCount) =>
				{
					Expect(pError).to.be.an('error');
					Expect(pError.message).to.contain('504');
					Expect(pRequestCount).to.equal(1);
					fDone();
				});
			}
		);
		test
		(
			'a 504 on a retry stops the retries',
			(fDone) =>
			{
				rasterizeAgainst([ 503, 504 ], {}, (pError, pRequestCount) =>
				{
					Expect(pError.message).to.contain('504');
					Expect(pRequestCount).to.equal(2);
					fDone();
				});
			}
		);
		for (const tmpStatus of [ 429, 500, 502, 503 ])
		{
			test
			(
				`a ${tmpStatus} is still retried, and a later success is used`,
				(fDone) =>
				{
					rasterizeAgainst([ tmpStatus, 200 ], {}, (pError, pRequestCount, pOutput) =>
					{
						Expect(pError).to.equal(null);
						Expect(pRequestCount).to.equal(2);
						Expect(pOutput).to.equal('status 200');
						fDone();
					});
				}
			);
		}
		test
		(
			'three retries by default',
			(fDone) =>
			{
				rasterizeAgainst([ 500 ], {}, (pError, pRequestCount) =>
				{
					Expect(pError).to.be.an('error');
					Expect(pRequestCount).to.equal(4);
					fDone();
				});
			}
		);
		test
		(
			'maxRetries of 0 turns retries off',
			(fDone) =>
			{
				rasterizeAgainst([ 500 ], { maxRetries: 0 }, (pError, pRequestCount) =>
				{
					Expect(pError).to.be.an('error');
					Expect(pRequestCount).to.equal(1);
					fDone();
				});
			}
		);
	}
);
