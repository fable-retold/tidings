var Chai = require('chai');
var Expect = Chai.expect;

var libHTTP = require('http');
var libOS = require('os');
var libFS = require('fs');
var libPath = require('path');

var rasterizeViaAPI = require('../source/behaviors/renderRasterizers/rasterizeViaAPI.js');

suite
(
	'Rasterize Via API',
	() =>
	{
		test
		(
			'a rasterizer that always answers 5xx is tried 3 times in total',
			function (fDone)
			{
				this.timeout(10000);

				let tmpAttempts = 0;
				const tmpServer = libHTTP.createServer((pRequest, pResponse) =>
				{
					tmpAttempts++;
					// Retry-After: 0 keeps the backoff out of the test's runtime
					pResponse.writeHead(500, { 'Retry-After': '0' });
					pResponse.end('rasterizer timed out');
				});

				tmpServer.listen(0, () =>
				{
					const tmpOutputFolder = libFS.mkdtempSync(libPath.join(libOS.tmpdir(), 'tidings-viaapi-')) + '/';
					const tmpState = (
						{
							Manifest: { Metadata: { Locations: { Stage: tmpOutputFolder } } },
							Scratch: {},
							Behaviors: { stateLog: () => {} },
						});
					const tmpTaskData = (
						{
							Output: 'index.pdf',
							Request: { url: `http://localhost:${tmpServer.address().port}/1.0/Rasterize/PDF`, method: 'POST', json: {} },
						});

					rasterizeViaAPI(tmpTaskData, tmpState,
						(pError) =>
						{
							tmpServer.close();
							Expect(pError).to.be.an('error');
							Expect(tmpAttempts).to.equal(3);
							fDone();
						});
				});
			}
		);
	}
);
