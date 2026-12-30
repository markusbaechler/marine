[out:json][timeout:60][bbox:-1.0,72.0,7.5,74.1];
(
  nwr["scuba_diving:divespot"]["scuba_diving:divespot"!="no"];
  nwr["sport"="scuba_diving"];
  nwr["seamark:type"~"^(dive_site|diving)$"];
  nwr["tourism"="dive_site"];
  nwr["historic"="wreck"]["name"];
  nwr["seamark:type"="wreck"]["name"];
);
out body center qt;
