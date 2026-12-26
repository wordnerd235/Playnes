// Sights worth a look: a low fly-by on charters, a mention when they're near in Free Flight, a star on
// the maps. Positions and facts from general knowledge, positions checked against the elevation tiles and
// by eye on the 3D map (docs/MISSIONS-REVIEW.md). Heights to fly at: scripts/world/landmark-heights.py.

import type { LatLon } from "../sim/geo.ts";
import HEIGHTS from "./landmarkHeights.json" with { type: "json" };

export interface Landmark extends LatLon {
  id: string;
  /** Spoken in "Look down! That's ___!" */
  spoken: string;
  fact: string;
  /** What stands there, ft above the ground (0: nature). */
  tall?: number;
}

/** A height above the sea (m) that passes low but safely over everything within 2.5 km. */
export const landmarkHeight = (id: string): number => (HEIGHTS as unknown as Record<string, [number, number]>)[id]?.[0] ?? 2500;
/** The top of a landmark, m above the sea (its star floats over it). */
export const landmarkTop = (l: Landmark): number => ((HEIGHTS as unknown as Record<string, [number, number]>)[l.id]?.[1] ?? 0) + (l.tall ?? 0) * 0.3048;

export const LANDMARKS: Landmark[] = [
  { id: "grandfather", spoken: "Grandfather Mountain", lat: 36.0967, lon: -81.8317, fact: "It has a swinging bridge way up high!" },
  { id: "norman", spoken: "Lake Norman", lat: 35.5506, lon: -80.9442, fact: "People made this giant lake by building a dam!" },
  { id: "mitchell", spoken: "Mount Mitchell", lat: 35.7648, lon: -82.2652, fact: "It's the tallest mountain east of the Mississippi River." },
  { id: "charlotte", spoken: "the city of Charlotte", lat: 35.2271, lon: -80.8431, fact: "Look at all the tall buildings!" },
  { id: "boone", spoken: "Boone Lake", lat: 36.4433, lon: -82.4386, fact: "Boats love this lake near home." },
  { id: "pee-dee", spoken: "the Pee Dee River", lat: 34.27, lon: -79.69, fact: "This river flows all the way to the ocean." },
  { id: "clingmans", spoken: "Clingmans Dome", lat: 35.5628, lon: -83.4985, fact: "It's the tallest mountain in the Great Smoky Mountains." },
  { id: "smokies", spoken: "the Great Smoky Mountains", lat: 35.65, lon: -83.55, fact: "The trees make a blue mist, so the mountains look smoky!" },
  { id: "biltmore", spoken: "the Biltmore House", lat: 35.5408, lon: -82.5523, fact: "It's the biggest house in America!" },
  { id: "chimney", spoken: "Chimney Rock", lat: 35.4392, lon: -82.2468, fact: "It's a giant rock tower on the side of a mountain." },
  { id: "rogers", spoken: "Mount Rogers", lat: 36.6597, lon: -81.5446, fact: "It's the tallest mountain in Virginia, and wild ponies live nearby!" },
  { id: "pilot", spoken: "Pilot Mountain", lat: 36.3401, lon: -80.4745, fact: "Long ago, travelers used it to find their way, just like a pilot!" },
  { id: "linville", spoken: "Linville Gorge", lat: 35.95, lon: -81.93, fact: "People call it the Grand Canyon of the East." },
  { id: "stone", spoken: "Stone Mountain", lat: 33.8053, lon: -84.1455, fact: "The whole mountain is one giant rock!" },
  { id: "atlanta", spoken: "the city of Atlanta", lat: 33.749, lon: -84.388, fact: "Look at all the skyscrapers!" },
  { id: "lanier", spoken: "Lake Lanier", lat: 34.2, lon: -83.95, fact: "People made this giant lake by building a dam!" },
  { id: "murray", spoken: "Lake Murray", lat: 34.06, lon: -81.27, fact: "People made this giant lake by building a dam!" },
  { id: "roanokestar", spoken: "the Roanoke Star", lat: 37.2508, lon: -79.9353, fact: "It's a giant star that lights up the mountain at night!" },
  { id: "atlantic", spoken: "the Atlantic Ocean", lat: 33.68, lon: -78.75, fact: "If you kept going, you'd fly all the way to Africa!" },
  // Around the country (26 Dec 2026)
  { id: "statue", spoken: "the Statue of Liberty", lat: 40.6892, lon: -74.0445, fact: "It came from France by ship, in 350 pieces!", tall: 305 },
  { id: "empire", spoken: "the Empire State Building", lat: 40.7484, lon: -73.9857, fact: "It was the tallest building in the world for about forty years.", tall: 1454 },
  { id: "goldengate", spoken: "the Golden Gate Bridge", lat: 37.8199, lon: -122.4783, fact: "Its two towers stand 746 feet above the water.", tall: 746 },
  { id: "alcatraz", spoken: "Alcatraz Island", lat: 37.827, lon: -122.423, fact: "It used to be a famous prison, with cold water all around.", tall: 100 },
  { id: "hollywood", spoken: "the Hollywood Sign", lat: 34.1341, lon: -118.3215, fact: "Each letter is as tall as a four-story building.", tall: 45 },
  { id: "canyon", spoken: "the Grand Canyon", lat: 36.0989, lon: -112.1077, fact: "It's about a mile deep!" },
  { id: "hoover", spoken: "Hoover Dam", lat: 36.016, lon: -114.7377, fact: "It's 726 feet tall, and it holds back all of Lake Mead." },
  { id: "vegas", spoken: "the Las Vegas Strip", lat: 36.1147, lon: -115.1728, fact: "At night, it's one of the brightest places on Earth.", tall: 1149 },
  { id: "rushmore", spoken: "Mount Rushmore", lat: 43.8791, lon: -103.4591, fact: "Each president's face is sixty feet tall." },
  { id: "arch", spoken: "the Gateway Arch", lat: 38.6247, lon: -90.1848, fact: "At 630 feet, it's the tallest arch in the world.", tall: 630 },
  { id: "willis", spoken: "the Willis Tower", lat: 41.8789, lon: -87.6359, fact: "It was the tallest building in the world for almost twenty-five years.", tall: 1729 },
  { id: "niagara", spoken: "Niagara Falls", lat: 43.0828, lon: -79.0742, fact: "More than three thousand tons of water go over the edge every second." },
  { id: "washington", spoken: "the Washington Monument", lat: 38.8895, lon: -77.0353, fact: "It was the tallest thing in the world when it was finished in 1884.", tall: 555 },
  { id: "needle", spoken: "the Space Needle", lat: 47.6205, lon: -122.3493, fact: "It was built for the 1962 World's Fair.", tall: 605 },
  { id: "rainier", spoken: "Mount Rainier", lat: 46.8523, lon: -121.7603, fact: "It's a volcano covered in ice!" },
  { id: "helens", spoken: "Mount Saint Helens", lat: 46.1912, lon: -122.1944, fact: "This volcano blew its top off in 1980." },
  { id: "crater", spoken: "Crater Lake", lat: 42.9446, lon: -122.109, fact: "It's the deepest lake in the country, and it's inside an old volcano!" },
  { id: "prismatic", spoken: "the Grand Prismatic Spring", lat: 44.5251, lon: -110.8382, fact: "It's the biggest hot spring in the country." },
  { id: "devils", spoken: "Devils Tower", lat: 44.5902, lon: -104.7146, fact: "It was America's very first national monument." },
  { id: "halfdome", spoken: "Half Dome", lat: 37.7459, lon: -119.5332, fact: "It stands almost a mile above Yosemite Valley." },
  { id: "shasta", spoken: "Mount Shasta", lat: 41.4092, lon: -122.1949, fact: "It's a volcano more than fourteen thousand feet tall." },
  { id: "tahoe", spoken: "Emerald Bay on Lake Tahoe", lat: 38.965, lon: -120.08, fact: "Lake Tahoe is the second deepest lake in the country." },
  { id: "monument", spoken: "Monument Valley", lat: 36.986, lon: -110.084, fact: "You've probably seen these red rocks in western movies." },
  { id: "meteor", spoken: "Meteor Crater", lat: 35.0275, lon: -111.0228, fact: "A rock from space made this hole about fifty thousand years ago!" },
  { id: "zion", spoken: "Zion Canyon", lat: 37.269, lon: -112.948, fact: "Its red cliffs are up to two thousand feet high." },
  { id: "pikes", spoken: "Pikes Peak", lat: 38.8409, lon: -105.0423, fact: "You can drive all the way to the top, above fourteen thousand feet." },
  { id: "denver", spoken: "the city of Denver", lat: 39.743, lon: -104.99, fact: "It's called the Mile High City, because it's a mile above the sea.", tall: 714 },
  { id: "dallas", spoken: "the city of Dallas", lat: 32.781, lon: -96.799, fact: "At night, the outlines of its towers light up in color.", tall: 921 },
  { id: "houston", spoken: "the Johnson Space Center", lat: 29.5593, lon: -95.09, fact: "Astronauts train here, and Mission Control is here, too.", tall: 100 },
  { id: "kennedy", spoken: "the Kennedy Space Center", lat: 28.586, lon: -80.6507, fact: "Rockets to the Moon took off from here!", tall: 526 },
  { id: "miami", spoken: "Miami Beach", lat: 25.7907, lon: -80.13, fact: "It's an island, with the ocean on one side and a bay on the other.", tall: 300 },
  { id: "sevenmile", spoken: "the Seven Mile Bridge", lat: 24.695, lon: -81.175, fact: "It's part of the road across the ocean to Key West." },
  { id: "superdome", spoken: "the Superdome in New Orleans", lat: 29.9511, lon: -90.0812, fact: "Its roof is one of the biggest domes in the world.", tall: 500 },
  { id: "alabama", spoken: "the battleship USS Alabama", lat: 30.6817, lon: -88.0144, fact: "It sailed in World War Two, and now it's a museum.", tall: 150 },
  { id: "pyramid", spoken: "the Memphis Pyramid", lat: 35.1556, lon: -90.0519, fact: "It's even taller than the Statue of Liberty!", tall: 321 },
  { id: "indy", spoken: "the Indianapolis Motor Speedway", lat: 39.795, lon: -86.2347, fact: "It has more seats than any other sports arena in the world.", tall: 100 },
  { id: "mackinac", spoken: "the Mackinac Bridge", lat: 45.8174, lon: -84.7278, fact: "It's five miles long, and it joins the two halves of Michigan.", tall: 552 },
  { id: "sleepingbear", spoken: "the Sleeping Bear Dunes", lat: 44.875, lon: -86.06, fact: "These hills of sand are up to 450 feet above Lake Michigan." },
  { id: "cadillac", spoken: "Cadillac Mountain", lat: 44.3526, lon: -68.2251, fact: "For part of the year, it's the first place in the country to see the sun rise." },
  { id: "mtwashington", spoken: "Mount Washington", lat: 44.2706, lon: -71.3033, fact: "The wind here once blew 231 miles an hour!" },
  { id: "fenway", spoken: "Fenway Park", lat: 42.3467, lon: -71.0972, fact: "It's the oldest ballpark in the major leagues.", tall: 750 },
  { id: "hatteras", spoken: "the Cape Hatteras Lighthouse", lat: 35.2505, lon: -75.5288, fact: "It's the tallest brick lighthouse in the country.", tall: 198 },
  { id: "wright", spoken: "the Wright Brothers Memorial", lat: 36.0143, lon: -75.6679, fact: "The very first airplane flights took off right here, in 1903!", tall: 60 },
  { id: "sumter", spoken: "Fort Sumter", lat: 32.7523, lon: -79.8747, fact: "The first shots of the Civil War were fired here." },
  { id: "pittsburgh", spoken: "the city of Pittsburgh", lat: 40.4417, lon: -80.008, fact: "Three rivers meet here, and it has more than four hundred bridges.", tall: 841 },
  { id: "newriver", spoken: "the New River Gorge Bridge", lat: 38.069, lon: -81.0828, fact: "It's 876 feet above the river!", tall: 876 },
  { id: "pioneerrock", spoken: "Chimney Rock in Nebraska", lat: 41.704, lon: -103.348, fact: "Pioneers on the Oregon Trail used it to find their way." },
  { id: "badlands", spoken: "the Badlands", lat: 43.79, lon: -101.9, fact: "Wind and water carved these hills, and they're full of fossils." },
  { id: "whitesands", spoken: "White Sands", lat: 32.78, lon: -106.326, fact: "It's the biggest field of white gypsum dunes in the world." },
  { id: "glacier", spoken: "Glacier National Park", lat: 48.6966, lon: -113.7183, fact: "Rivers of ice carved these valleys long ago." },
  { id: "teton", spoken: "the Grand Teton", lat: 43.7411, lon: -110.8024, fact: "It rises seven thousand feet straight up from the valley." },
  { id: "shoshone", spoken: "Shoshone Falls", lat: 42.5953, lon: -114.401, fact: "It's even taller than Niagara Falls!" },
  { id: "coulee", spoken: "Grand Coulee Dam", lat: 47.956, lon: -118.981, fact: "It's one of the biggest concrete structures in the world." },
  { id: "badwater", spoken: "Badwater Basin in Death Valley", lat: 36.23, lon: -116.768, fact: "It's the lowest place in North America, below the level of the sea!" },
  { id: "coronado", spoken: "the Coronado Bridge", lat: 32.6895, lon: -117.1533, fact: "It's tall enough for big Navy ships to sail underneath.", tall: 200 },
  { id: "monticello", spoken: "Monticello", lat: 38.0086, lon: -78.4532, fact: "Thomas Jefferson designed this house himself. It's on the back of a nickel!" },
  { id: "paloduro", spoken: "Palo Duro Canyon", lat: 34.94, lon: -101.66, fact: "It's the second biggest canyon in the country." },
  { id: "lambeau", spoken: "Lambeau Field", lat: 44.5013, lon: -88.0622, fact: "Football fans here wear hats shaped like cheese!", tall: 140 },
  { id: "airmuseum", spoken: "the Air Force Museum in Ohio", lat: 39.781, lon: -84.11, fact: "It's the biggest military airplane museum in the world." },
];
