// ##### Part of the **[retold](https://fable-retold.io/)** system
/**
* @license MIT
* @author <steven@velozo.com>
*/

/**
 * Build the report identity for a log payload, so an operator reading a log line (or an alert
 * derived from one) can tell which render produced it.
 *
 * Deliberately not folded into the message text: alert de-duplication keys off the message, and a
 * per-render GUID in there would make every line a unique key.
 *
 * @param {object} pState - the report render state
 * @return {object|false} the report identity, or false when render metadata is not available yet
 */
const buildReportIdentity = (pState) =>
{
	if (!pState || !pState.Manifest || !pState.Manifest.Metadata)
	{
		return false;
	}

	return (
		{
			GUIDReportDescription: pState.Manifest.Metadata.GUIDReportDescription,
			Type: pState.Manifest.Metadata.Type,
			Renderer: pState.Manifest.Metadata.Renderer,
		});
};

/**
 * Log something to the manifest with the state passed in.
 *
 * @param {object} pState - the report render state
 * @param {string} pLogEntry - the message to record on the manifest and emit to the logger
 * @param {Error|string|boolean} [pError] - an error to attach; `true` means "log this as an error" with no payload
 * @param {'info'|'warn'|'error'|'fatal'} [pLogLevel] - explicit level; defaults to `error` when pError is set, `info` otherwise
 * @return {void}
 */
module.exports = (pState, pLogEntry, pError, pLogLevel) =>
{
	pState.Manifest.Log.push(new Date().toUTCString() + ': ' + pLogEntry);

	const tmpRequestedLevel = pLogLevel || (pError ? 'error' : 'info');
	// An unknown level must not throw: callers log from inside child process and fs callbacks.
	const tmpLogLevel = (typeof(pState.Fable.log[tmpRequestedLevel]) === 'function') ? tmpRequestedLevel : 'error';

	if (tmpLogLevel === 'info')
	{
		pState.Fable.log.info(pLogEntry);
		return;
	}

	let payload = {};

	if (typeof(pError) === 'object')
	{
		payload = { Error: pError.message, Stack: pError.stack };
	}
	else if (typeof(pError) === 'string')
	{
		payload = { Error: pError };
	}
	else if ((typeof(pError) !== 'boolean') && (typeof(pError) !== 'undefined'))
	{
		payload = { Error: JSON.stringify(pError), ErrorType: typeof(pError) };
	}

	const tmpReportIdentity = buildReportIdentity(pState);
	if (tmpReportIdentity)
	{
		payload.Report = tmpReportIdentity;
	}

	pState.Fable.log[tmpLogLevel](pLogEntry, payload);
};
