[out:json][timeout:180][bbox:-1.0,72.0,7.5,74.1];
(
  way["natural"="coastline"];
  way["natural"="reef"];
  relation["natural"="reef"];
  way["natural"="beach"];
  relation["natural"="beach"];
  nwr["place"~"^(island|islet)$"];
  way["natural"="land"];
  way["natural"="shoal"];
  way["natural"="sand"];
);
out tags geom;
