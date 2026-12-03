let loader;

function places() {
  if (globalThis.google?.maps?.importLibrary) return google.maps.importLibrary("places");
  if (loader) return loader;
  const key = globalThis.__LUMIO_CONFIG__?.googleMapsKey || document.querySelector('meta[name="lumio-google-maps-key"]')?.content;
  if (!key) return Promise.reject(new Error("Address lookup is unavailable."));
  loader = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const callback = "__lumioGooglePlacesReady";
    const finish = error => {
      clearTimeout(timer);
      delete globalThis[callback];
      if (error) {
        script.remove();
        reject(error);
      } else {
        resolve(google.maps.importLibrary("places"));
      }
    };
    const timer = setTimeout(() => finish(new Error("Address lookup timed out.")), 10000);
    globalThis[callback] = () => finish();
    script.onerror = () => finish(new Error("Address lookup could not load."));
    script.src = "https://maps.googleapis.com/maps/api/js?" + new URLSearchParams({
      key, callback, loading: "async", v: "weekly", region: "AU", language: "en-AU",
    });
    script.async = true;
    document.head.append(script);
  }).catch(error => {
    loader = undefined;
    throw error;
  });
  return loader;
}

export async function findAddresses(input, signal, session) {
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await places();
  signal.throwIfAborted();
  session.current ??= new AutocompleteSessionToken();
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input, includedRegionCodes: ["au"], sessionToken: session.current,
  });
  signal.throwIfAborted();
  return suggestions.flatMap(({ placePrediction: prediction }) => prediction ? [{
    id: prediction.placeId,
    text: prediction.mainText?.toString() ?? prediction.text.toString(),
    secondary: prediction.secondaryText?.toString() ?? "",
    full: prediction.text.toString(),
    prediction,
  }] : []);
}

export async function addressDetails(suggestion) {
  const place = suggestion.prediction.toPlace();
  await place.fetchFields({ fields: ["formattedAddress", "addressComponents"] });
  const get = (type, field = "longText") =>
    place.addressComponents?.find(component => component.types.includes(type))?.[field] ?? "";
  const street = [get("street_number"), get("route")].filter(Boolean).join(" ");
  return {
    unit: get("subpremise"),
    street,
    suburb: get("locality") || get("postal_town") || get("sublocality_level_1"),
    state: get("administrative_area_level_1", "shortText"),
    postcode: get("postal_code"),
    placeId: suggestion.id,
    formatted: place.formattedAddress || suggestion.full,
  };
}
