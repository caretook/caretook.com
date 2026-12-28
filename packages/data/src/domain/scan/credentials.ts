/**
 * The letters after a clinician's name, without their dots, hyphens and slashes: the usual ones, then those of
 * Wikipedia's lists of nursing credentials and of U.S. professional designations in health care (but for the few
 * that are a state, a word or a name too), then a few well-known ones those lists lack, from no list: the
 * pharmacy boards' (BCPS and its like), BCBA, AuD, ATC, CTRS, CADC.
 */
export const CREDENTIAL: ReadonlySet<string> = new Set(
  (
    "md do np fnp fnpc fnpbc anp agnp agnpc acnp aprn arnp cnp pa pac rn lpn lvn bsn msn dnp cns pt dpt ot otr otrl " +
    "slp cccslp dds dmd dpm od pharmd rph phd psyd lcsw lmsw licsw msw lmft lpc lpcc lmhc rd rdn ldn cnm crna dc " +
    "mbbs mdiv lsw cpo jd bchis lac lmt cna lmhca lisw facc facp facs faap mph cde cdces rrt cma " +
    "rnbc dns drnp edd apn npc npp crnp crnfa rnfa crni crrn crrna crnl crno cnor cnl cnml cnn cnrn ccrn cfrn cpan " +
    "cpen cpn cpnp cphq cmsrn ccm acnpbc acnpc acnpcag acnsbc agacnpbc agpcnpbc agnpbc anpbc anpc pmhnp pmhnpbc pmhbc " +
    "pmhcnsbc pnpbc pnpac pnppc nnpbc whnp whnpbc enpbc enpc aocn aocnp aocns ocn ccns cwcn cwocn cws cfcn chpn cchp " +
    "cctc rncob rncnic rncmnn rnclrn pccn tcrn scrn cgrn curn cvrnbc cphon cpon cohn cohns ccds faan faanp faha faen " +
    "nmd dnap cpht otd cota pta slpd msslp mtbc cdn lcpc acmrn rdh bcps bcop bcacp bcgp bcba aud atc ctrs cadc " +
    "lcswc lcswr lpcs mspt mbchb facfas facfaom ncc ccca faao abpp cssd lcdc ladc cadcii " +
    "medica medico enfermera enfermero"
  ).split(" "),
);
