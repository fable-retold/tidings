/**
* Get the Report Datum
*
* @license MIT
*
* @author Steven Velozo <steven@velozo.com>
* @module Tidings
*/

/**
* Codes a failed ReportSync answers with, alongside a readable Error string, when fable
* settings.Tidings.ReportSync.ErrorCodes is true. The response stays 200 with the GUID so existing callers keep
* working; callers decide what a failure means for their user.
*/
const RENDER_ERROR_CODES = (
{
	// The report type has no report_definition.json in the definition folder.
	DefinitionNotFound: 'DefinitionNotFound',
	// The render pipeline failed for any other reason.
	RenderFailed: 'RenderFailed',
	// The render finished without error but staged no default file (e.g. a renderer the definition lacks).
	NoOutput: 'NoOutput'
});

/**
* A readable one-line description of a render error, which may be an Error, a string or a plain object
* (a serialized fs error has code and syscall but no enumerable message).
*
* @param {any} pError - The error the render callback received.
* @return {string}
*/
const describeError = (pError) =>
{
	if (typeof(pError) === 'string')
	{
		return pError;
	}
	if (pError && pError.message)
	{
		return pError.message;
	}
	if (pError && pError.code)
	{
		return pError.syscall ? `${pError.code} (${pError.syscall})` : `${pError.code}`;
	}
	return 'unknown error';
};

/**
* Classify a render error; the message names the report type but never a server path.
*
* @param {any} pError - The error the render callback received.
* @param {string} pType - The report type that was requested.
* @return {{ ErrorCode: string, Error: string }}
*/
const classifyRenderError = (pError, pType) =>
{
	if (pError && (pError.code === 'ENOENT') && (typeof(pError.path) === 'string') && pError.path.endsWith('report_definition.json'))
	{
		return { ErrorCode: RENDER_ERROR_CODES.DefinitionNotFound, Error: `No report definition for type [${pType}]` };
	}
	return { ErrorCode: RENDER_ERROR_CODES.RenderFailed, Error: `Report render failed for type [${pType}]: ${describeError(pError)}` };
};

/**
* Check that a finished render staged its default file.
*
* @param {Object} pTidings - The tidings instance.
* @param {string} pReportGUID - The rendered report.
* @param {function} fCallback - Called with (null) when output exists or cannot be judged, else ({ ErrorCode, Error }).
*/
const checkForRenderOutput = (pTidings, pReportGUID, fCallback) =>
{
	pTidings.getReportStatus(pReportGUID,
		(pStatusError, pManifestData) =>
		{
			let tmpMetadata = null;
			try
			{
				tmpMetadata = JSON.parse(pManifestData).Metadata;
			}
			catch (pParseError)
			{
				// No readable manifest means nothing to judge the output against.
			}
			if (pStatusError || !tmpMetadata || !tmpMetadata.DefaultFile)
			{
				return fCallback(null);
			}
			pTidings.libraries.DropBag.fileExists(
				{
					File: tmpMetadata.DefaultFile,
					Path: `${pTidings.fable.settings.Tidings.ReportOutputFolder}${pReportGUID}/Stage`
				},
				(pExistsError, pFileExists) =>
				{
					if (pExistsError || pFileExists)
					{
						return fCallback(null);
					}
					return fCallback(
						{
							ErrorCode: RENDER_ERROR_CODES.NoOutput,
							Error: `Report type [${tmpMetadata.Type}] rendered with [${tmpMetadata.Renderer}] produced no ${tmpMetadata.DefaultFile}`
						});
				});
		});
};

/**
* Render a report and answer when it is done: { GUIDReportDescription } on success. A failed render adds the
* raw error as Error; with settings.Tidings.ReportSync.ErrorCodes, it adds { ErrorCode, Error } instead, and
* so does a render that produced nothing.
*/
module.exports = (pRequest, pResponse, fNext) =>
{
	pRequest.Datum = pRequest.body;

	if (typeof(pRequest.Datum) !== 'object')
	{
		// Invalid Datum
		return pRequest.Tidings.commonservices.sendCodedError('Error Rendering Report: invalid Datum', {}, pRequest, pResponse, fNext);
	}

	const tmpReportSyncSettings = (pRequest.Tidings.fable.settings.Tidings && pRequest.Tidings.fable.settings.Tidings.ReportSync) || {};
	const tmpAnswerErrorCodes = (tmpReportSyncSettings.ErrorCodes === true);
	const tmpReportType = (pRequest.Datum.TidingsData && pRequest.Datum.TidingsData.Type) || 'default';

	pRequest.Tidings.commonservices.log.info('Starting to render a report (sync)');
	const tmpReportGUID = pRequest.Tidings.render(pRequest.Datum,
		(pError) =>
		{
			const tmpReportRenderReponse = { GUIDReportDescription: tmpReportGUID };
			if (!tmpAnswerErrorCodes)
			{
				if (pError)
				{
					pRequest.Tidings.commonservices.fable.log.error('Error Rendering Report: ' + pError, {}, pRequest, pResponse, fNext);
					tmpReportRenderReponse.Error = pError;
				}
				pResponse.send(tmpReportRenderReponse);
				return fNext();
			}

			if (pError)
			{
				Object.assign(tmpReportRenderReponse, classifyRenderError(pError, tmpReportType));
				pRequest.Tidings.commonservices.log.error(`Error Rendering Report ${tmpReportGUID}: [${tmpReportRenderReponse.ErrorCode}] ${tmpReportRenderReponse.Error}`);
				pResponse.send(tmpReportRenderReponse);
				return fNext();
			}

			checkForRenderOutput(pRequest.Tidings, tmpReportGUID,
				(pOutputProblem) =>
				{
					if (pOutputProblem)
					{
						Object.assign(tmpReportRenderReponse, pOutputProblem);
						pRequest.Tidings.commonservices.log.error(`Error Rendering Report ${tmpReportGUID}: [${pOutputProblem.ErrorCode}] ${pOutputProblem.Error}`);
					}
					pResponse.send(tmpReportRenderReponse);
					return fNext();
				});
		});
};

module.exports.RENDER_ERROR_CODES = RENDER_ERROR_CODES;
