/** Big cities by pincode. The first three digits name a postal district. Four are needed where two cities share one. */

const CITIES: Record<string, string> = {
  110: 'Delhi', 121: 'Faridabad', 122: 'Gurugram', 141: 'Ludhiana', 143: 'Amritsar', 160: 'Chandigarh', 2010: 'Ghaziabad', 2013: 'Noida', 208: 'Kanpur', 221: 'Varanasi', 226: 'Lucknow', 248: 'Dehradun', 282: 'Agra',
  302: 'Jaipur', 342: 'Jodhpur', 360: 'Rajkot', 380: 'Ahmedabad', 390: 'Vadodara', 395: 'Surat',
  400: 'Mumbai', 4006: 'Thane', 4007: 'Navi Mumbai', 403: 'Goa', 411: 'Pune', 422: 'Nashik', 440: 'Nagpur', 452: 'Indore', 462: 'Bhopal', 492: 'Raipur',
  500: 'Hyderabad', 520: 'Vijayawada', 530: 'Visakhapatnam', 560: 'Bengaluru', 570: 'Mysuru', 575: 'Mangaluru',
  600: 'Chennai', 620: 'Tiruchirappalli', 625: 'Madurai', 636: 'Salem', 641: 'Coimbatore', 682: 'Kochi', 695: 'Thiruvananthapuram',
  700: 'Kolkata', 751: 'Bhubaneswar', 781: 'Guwahati', 800: 'Patna', 834: 'Ranchi',
};

/** Empty when the pincode is not in our small table. */
export const cityOf = (pincode: string) => CITIES[pincode.slice(0, 4)] ?? CITIES[pincode.slice(0, 3)] ?? '';
