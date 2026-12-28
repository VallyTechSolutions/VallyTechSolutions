# VallyTechSolutions Products

VallyTechSolutions builds and operates independent technology products. Each product has its own source path, service boundary, data and deployment lifecycle.

## JV Fish

VallyTechSolutions-owned browser automation and research platform.

- Source: `products/jv-fish/`
- Runtime: isolated Node.js + Playwright service
- Data: dedicated Neon project `jv-fish-platform`
- Purpose: operate browser tasks, extract public information, retain task history and support approved workflows.
- Independence: not a BizAssist AI module and must not require BizAssist to run.
- Deployment: separate service, configured from this product directory.
- Status: foundation under security hardening; not production-ready until integration and end-to-end tests pass.

Other VallyTechSolutions products, including Cloud and Mobile Developer, retain their own independent product boundaries.
