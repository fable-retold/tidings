/* The Concurrent Assets Report */

module.exports = (
{
	preCollect: (pState, fCallback) =>
	{
		// The test passes in where its asset server listens and how many assets to collect
		const tmpBaseURL = pState.Datum.AssetServerURL;
		for (let i = 1; i <= pState.Datum.AssetCount; i++)
		{
			pState.Manifest.AssetCollectionList.push({ URL: `${tmpBaseURL}/asset/${i}`, File: `Asset_${i}.txt` });
		}
		// A second entry for the first file from another URL: the last entry is the one that should land
		pState.Manifest.AssetCollectionList.push({ URL: `${tmpBaseURL}/asset/replacement`, File: 'Asset_1.txt' });
		fCallback(false, pState);
	}
});
