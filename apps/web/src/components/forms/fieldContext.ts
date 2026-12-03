import { createContext, useContext } from 'react';

/** The id (and aria-describedby) a FormField gives its control. PhoneInput, MoneyInput, DateSelect and RangeSlider read it. */
export const FieldIdContext = createContext<{ id?: string; describedBy?: string }>({});
export const useFieldId = () => useContext(FieldIdContext);
