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
		/**
		* Rasterize against a local server that always answers 500, and report how many requests it received.
		*
		* @param {Object} pTidingsSettings - fable settings.Tidings for the render.
		* @param {Object} pRequestOptions - Extra options for the task's Request.
		* @param {function} fCallback - Called with (pError, pAttempts).
		*/
		const countAttemptsAgainstFailingRasterizer = (pTidingsSettings, pRequestOptions, fCallback) =>
		{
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
						Fable: { settings: { Tidings: pTidingsSettings } },
						Manifest: { Metadata: { Locations: { Stage: tmpOutputFolder } } },
						Scratch: {},
						Behaviors: { stateLog: () => {} },
					});
				const tmpTaskData = (
					{
						Output: 'index.pdf',
						Request: Object.assign({ url: `http://localhost:${tmpServer.address().port}/1.0/Rasterize/PDF`, method: 'POST', json: {} }, pRequestOptions),
					});

				rasterizeViaAPI(tmpTaskData, tmpState,
					(pError) =>
					{
						tmpServer.close();
						fCallback(pError, tmpAttempts);
					});
			});
		};

		test
		(
			'a rasterizer that always answers 5xx is tried 4 times in total by default',
			function (fDone)
			{
				this.timeout(10000);
				countAttemptsAgainstFailingRasterizer({}, {},
					(pError, pAttempts) =>
					{
						Expect(pError).to.be.an('error');
						Expect(pAttempts).to.equal(4);
						fDone();
					});
			}
		);
		test
		(
			'ViaAPI.MaxRetries sets how many times a failing rasterizer is retried',
			function (fDone)
			{
				this.timeout(10000);
				countAttemptsAgainstFailingRasterizer({ ViaAPI: { MaxRetries: 2 } }, {},
					(pError, pAttempts) =>
					{
						Expect(pError).to.be.an('error');
						Expect(pAttempts).to.equal(3);
						fDone();
					});
			}
		);
		test
		(
			'a request maxRetries wins over ViaAPI.MaxRetries',
			function (fDone)
			{
				this.timeout(10000);
				countAttemptsAgainstFailingRasterizer({ ViaAPI: { MaxRetries: 2 } }, { maxRetries: 1 },
					(pError, pAttempts) =>
					{
						Expect(pError).to.be.an('error');
						Expect(pAttempts).to.equal(2);
						fDone();
					});
			}
		);
		test
		(
			'an invalid ViaAPI.MaxRetries falls back to the default',
			function (fDone)
			{
				this.timeout(10000);
				countAttemptsAgainstFailingRasterizer({ ViaAPI: { MaxRetries: 'few' } }, {},
					(pError, pAttempts) =>
					{
						Expect(pError).to.be.an('error');
						Expect(pAttempts).to.equal(4);
						fDone();
					});
			}
		);
	}
);
