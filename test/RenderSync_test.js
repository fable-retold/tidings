/**
* Unit tests for the synchronous render endpoint's failure answers, and for asset download concurrency
*
* @license     MIT
*/

var Chai = require('chai');
var Expect = Chai.expect;

var libHTTP = require('http');
var libFS = require('fs');
var libRequest = require('request');

var libTidings = require('../source/Tidings.js');
var Fable3 = require('fable');
var Orator6 = require('orator');
var OratorServiceServerRestify = require('orator-serviceserver-restify');

// Separate from the 9042 the other suites use, so this suite can run on its own
var TIDINGS_PORT = 9043;
var ASSET_SERVER_PORT = 9044;
var STAGE_FOLDER = `${__dirname}/../stage/`;
var ASSET_COUNT = 6;

suite
(
	'Tidings RenderSync',
	() =>
	{
		let _Fable3;
		let _Orator;
		let _AssetServer;
		// How many asset GETs the test server is serving at once, and the most it ever served together
		let _AssetGetsInFlight = 0;
		let _MaxAssetGetsInFlight = 0;

		const renderSync = (pDatum, fCallback) =>
		{
			libRequest.post({ url: `http://localhost:${TIDINGS_PORT}/1.0/ReportSync`, json: pDatum }, fCallback);
		};

		const readStagedAsset = (pReportGUID, pFileName) =>
		{
			return libFS.readFileSync(`${STAGE_FOLDER}${pReportGUID}/Assets/${pFileName}`, 'utf8');
		};

		suiteSetup
		(
			(fDone) =>
			{
				// Every asset GET is held for 100ms so overlapping downloads are observable
				_AssetServer = libHTTP.createServer(
					(pRequest, pResponse) =>
					{
						const tmpBody = `content of ${pRequest.url}`;
						pResponse.setHeader('Content-Type', 'text/plain');
						pResponse.setHeader('Content-Length', Buffer.byteLength(tmpBody));
						if (pRequest.method === 'HEAD')
						{
							return pResponse.end();
						}
						_AssetGetsInFlight++;
						_MaxAssetGetsInFlight = Math.max(_MaxAssetGetsInFlight, _AssetGetsInFlight);
						setTimeout(
							() =>
							{
								_AssetGetsInFlight--;
								pResponse.end(tmpBody);
							}, 100);
					});

				_AssetServer.listen(ASSET_SERVER_PORT,
					() =>
					{
						_Fable3 = new Fable3(
							{
								Product: 'TidingsRenderSyncTest',
								APIServerPort: TIDINGS_PORT,
								LogNoisiness: 0,
								Tidings:
								{
									ReportDefinitionFolder: `${__dirname}/reports/`,
									ReportOutputFolder: STAGE_FOLDER,
									TidingsServerAddress: `http://localhost:${TIDINGS_PORT}`
								},
								LogStreams:
								[
									{
										level: 'trace',
										path: `${__dirname}/../Tests-Run.log`
									}
								]
							});

						_Fable3.addServiceType('OratorServiceServer', OratorServiceServerRestify);
						_Fable3.addServiceType('Orator', Orator6);
						_Orator = _Fable3.instantiateServiceProvider('Orator', {}, 'Orator-RenderSync-Test');

						_Orator.initialize(
							() =>
							{
								_Orator.webServer.server.use(_Orator.webServer.bodyParser());
								const tmpTidings = libTidings.new(_Fable3);
								tmpTidings.connectRoutes(_Orator.webServer);
								tmpTidings.connectOutputRoutes(_Orator);
								_Orator.startService(fDone);
							});
					});
			}
		);

		suiteTeardown
		(
			(fDone) =>
			{
				_AssetServer.close(
					() =>
					{
						_Orator.stopService(fDone);
					});
			}
		);

		suite
		(
			'Failure answers by default',
			() =>
			{
				test
				(
					'a report type with no definition answers the raw error, with no ErrorCode',
					(fDone) =>
					{
						renderSync({ Name: 'Missing Type', TidingsData: { Type: 'nosuchtype', Renderer: 'html' } },
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pResponse.statusCode).to.equal(200);
								Expect(pBody.GUIDReportDescription).to.be.a('string');
								Expect(pBody).to.not.have.property('ErrorCode');
								Expect(pBody.Error).to.be.an('object');
								Expect(pBody.Error.code).to.equal('ENOENT');
								fDone();
							});
					}
				);
				test
				(
					'a renderer the definition lacks answers the GUID alone',
					(fDone) =>
					{
						renderSync({ Name: 'Missing Renderer', TidingsData: { Type: 'default', Renderer: 'pdf' } },
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pResponse.statusCode).to.equal(200);
								Expect(pBody).to.deep.equal({ GUIDReportDescription: pBody.GUIDReportDescription });
								Expect(pBody.GUIDReportDescription).to.be.a('string');
								fDone();
							});
					}
				);
			}
		);

		suite
		(
			'Failure answers with ReportSync.ErrorCodes',
			() =>
			{
				setup
				(
					() =>
					{
						_Fable3.settings.Tidings.ReportSync = { ErrorCodes: true };
					}
				);

				teardown
				(
					() =>
					{
						delete _Fable3.settings.Tidings.ReportSync;
					}
				);

				test
				(
					'a report type with no definition answers DefinitionNotFound, without a server path',
					(fDone) =>
					{
						renderSync({ Name: 'Missing Type', TidingsData: { Type: 'nosuchtype', Renderer: 'html' } },
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pResponse.statusCode).to.equal(200);
								Expect(pBody.GUIDReportDescription).to.be.a('string');
								Expect(pBody.ErrorCode).to.equal('DefinitionNotFound');
								Expect(pBody.Error).to.equal('No report definition for type [nosuchtype]');
								fDone();
							});
					}
				);
				test
				(
					'a renderer the definition lacks answers NoOutput instead of a silent success',
					(fDone) =>
					{
						renderSync({ Name: 'Missing Renderer', TidingsData: { Type: 'default', Renderer: 'pdf' } },
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pResponse.statusCode).to.equal(200);
								Expect(pBody.GUIDReportDescription).to.be.a('string');
								Expect(pBody.ErrorCode).to.equal('NoOutput');
								Expect(pBody.Error).to.equal('Report type [default] rendered with [pdf] produced no index.html');
								fDone();
							});
					}
				);
				test
				(
					'a good render answers the GUID and no error',
					(fDone) =>
					{
						renderSync({ Name: 'Good Render', TidingsData: { Type: 'default', Renderer: 'html' } },
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pResponse.statusCode).to.equal(200);
								Expect(pBody.GUIDReportDescription).to.be.a('string');
								Expect(pBody).to.not.have.property('ErrorCode');
								Expect(pBody).to.not.have.property('Error');
								Expect(libFS.existsSync(`${STAGE_FOLDER}${pBody.GUIDReportDescription}/Stage/index.html`)).to.equal(true);
								fDone();
							});
					}
				);
			}
		);

		suite
		(
			'Asset download concurrency',
			() =>
			{
				const tmpAssetDatum = (
					{
						Name: 'Concurrent Assets',
						TidingsData: { Type: 'concurrentassets', Renderer: 'html' },
						AssetServerURL: `http://localhost:${ASSET_SERVER_PORT}`,
						AssetCount: ASSET_COUNT
					});

				const expectAllAssetsStaged = (pReportGUID) =>
				{
					for (let i = 2; i <= ASSET_COUNT; i++)
					{
						Expect(readStagedAsset(pReportGUID, `Asset_${i}.txt`)).to.equal(`content of /asset/${i}`);
					}
					// Asset_1.txt was listed twice; the later entry is what a serial run leaves on disk
					Expect(readStagedAsset(pReportGUID, 'Asset_1.txt')).to.equal('content of /asset/replacement');
				};

				teardown
				(
					() =>
					{
						delete _Fable3.settings.Tidings.AssetDownload;
					}
				);

				test
				(
					'assets download one at a time by default',
					(fDone) =>
					{
						_MaxAssetGetsInFlight = 0;
						renderSync(tmpAssetDatum,
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pBody).to.not.have.property('Error');
								Expect(_MaxAssetGetsInFlight).to.equal(1);
								expectAllAssetsStaged(pBody.GUIDReportDescription);
								fDone();
							});
					}
				);
				test
				(
					'AssetDownload.Concurrency downloads in parallel, one download per stage file',
					(fDone) =>
					{
						_Fable3.settings.Tidings.AssetDownload = { Concurrency: 4 };
						_MaxAssetGetsInFlight = 0;
						renderSync(tmpAssetDatum,
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(pBody).to.not.have.property('Error');
								Expect(_MaxAssetGetsInFlight).to.be.above(1);
								Expect(_MaxAssetGetsInFlight).to.be.at.most(4);
								expectAllAssetsStaged(pBody.GUIDReportDescription);
								fDone();
							});
					}
				);
				test
				(
					'an invalid AssetDownload.Concurrency falls back to one at a time',
					(fDone) =>
					{
						_Fable3.settings.Tidings.AssetDownload = { Concurrency: 'lots' };
						_MaxAssetGetsInFlight = 0;
						renderSync(tmpAssetDatum,
							(pError, pResponse, pBody) =>
							{
								Expect(pError).to.equal(null);
								Expect(_MaxAssetGetsInFlight).to.equal(1);
								expectAllAssetsStaged(pBody.GUIDReportDescription);
								fDone();
							});
					}
				);
			}
		);
	}
);
