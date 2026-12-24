import { expect, test } from 'vitest';
import { maskPersonalData, parseAddress } from '../src/address.ts';

test.each([
  ['Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038', { line1: 'Flat 302, Shanti Apartments, Sector 21', landmark: 'SBI ATM', pincode: '560038' }],
  ['B-17, Green Park Extension, Hanuman temple ke paas, 226010', { line1: 'B-17, Green Park Extension', landmark: 'Hanuman temple', pincode: '226010' }],
  ['मकान 14, शिवाजी कॉलोनी, सरकारी स्कूल के पास, पिनकोड 110016', { line1: 'मकान 14, शिवाजी कॉलोनी', landmark: 'सरकारी स्कूल', pincode: '110016' }],
  ['Deliver tomorrow evening please. New address is House 9, MG Road, opposite City Mall, 560 038', { line1: 'House 9, MG Road', landmark: 'City Mall', pincode: '560038' }],
  ['pincode 40002', { badPincode: '40002' }],
  ['Main ghar pe nahi tha, kal dopahar theek hai', {}],
  ['Deliver tomorrow after 5 pm', {}],
  ['My number is 9876543210', {}],
])('reads "%s"', (message, expected) => {
  expect(parseAddress(message)).toEqual(expected);
});

test.each([
  'I am Kavya Sharma, call 98765 43210 or kavya@example.com',
  'Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038, come tomorrow',
  'Mera address B-17, Green Park Extension, Hanuman temple ke paas, 226010 hai, +91 9876543210',
])('hides personal data in "%s"', (message) => {
  const safe = maskPersonalData(message, 'Kavya Sharma');
  for (const secret of ['Kavya', 'Sharma', '98765', '43210', 'example.com', '302', 'Shanti', 'SBI', '560038', 'B-17', 'Green Park', 'Hanuman', '226010']) {
    expect(safe).not.toContain(secret);
  }
});
