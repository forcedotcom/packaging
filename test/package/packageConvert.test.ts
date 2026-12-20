/*
 * Copyright 2026, Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect } from 'chai';
import sinon from 'sinon';
import { instantiateContext, MockTestOrgData, restoreContext, stubContext } from '@salesforce/core/testSetup';
import {
  ConfigAggregator,
  Connection,
  Lifecycle,
  Messages,
  ScratchOrgSettingsGenerator,
  SfProject,
} from '@salesforce/core';
import { Duration } from '@salesforce/kit';
import {
  convertPackage,
  createPackageVersionCreateRequest,
  findOrCreatePackage2,
} from '../../src/package/packageConvert';
import { PackageEvents } from '../../src/interfaces';
import { MetadataResolver } from '../../src/package/packageVersionCreate';
import * as pkgUtils from '../../src/utils/packageUtils';

Messages.importMessagesDirectory(__dirname);
const messages = Messages.loadMessages('@salesforce/packaging', 'package_version_create');

describe('packageConvert', () => {
  const $$ = instantiateContext();
  const testOrg = new MockTestOrgData();

  beforeEach(async () => {
    stubContext($$);
    await $$.stubAuths(testOrg);
  });

  afterEach(() => {
    restoreContext($$);
  });

  describe('createPackageVersionCreateRequest', () => {
    it('should return a valid request with installationkey and buildinstance', async () => {
      $$.inProject(true);
      const definitionFile = {
        orgName: 'test org name',
        edition: 'Developer',
        features: ['EnableSetPasswordInApi', 'PersonAccounts', 'MultiCurrency'],
        settings: {
          lightningExperienceSettings: {
            enableS1DesktopEnabled: true,
          },
          languageSettings: {
            enableTranslationWorkbench: true,
          },
        },
      };
      const packageVersTmpRoot = path.join(os.tmpdir(), 'config');
      await fs.promises.mkdir(packageVersTmpRoot, { recursive: true });
      const scratchDefPath = path.join(packageVersTmpRoot, 'scratch.json');
      await fs.promises.writeFile(scratchDefPath, JSON.stringify(definitionFile, undefined, 2));
      const request = await createPackageVersionCreateRequest(
        { installationkey: '123', definitionfile: scratchDefPath, buildinstance: 'myInstance', codecoverage: true },
        '0Ho3i000000Gmj6CAC',
        '54.0',
        undefined
      );
      expect(request).to.have.all.keys(
        'CalculateCodeCoverage',
        'InstallKey',
        'Instance',
        'IsConversionRequest',
        'Package2Id',
        'VersionInfo'
      );
      expect(request.InstallKey).to.equal('123');
      expect(request.Instance).to.equal('myInstance');
      expect(request.IsConversionRequest).to.equal(true);
      expect(request.Package2Id).to.equal('0Ho3i000000Gmj6CAC');
      expect(request.CalculateCodeCoverage).to.equal(true);
      // the most we can assert about VersionInfo because it is a zip file string representation, which changes with time
      expect(typeof request.VersionInfo).to.equal('string');
    });

    it('should return a valid request', async () => {
      $$.inProject(true);
      const request = await createPackageVersionCreateRequest({}, '0Ho3i000000Gmj6CAC', '54.0', undefined);
      expect(request).to.have.all.keys(
        'CalculateCodeCoverage',
        'InstallKey',
        'Instance',
        'IsConversionRequest',
        'Package2Id',
        'VersionInfo'
      );
      expect(request.InstallKey).to.equal(undefined);
      expect(request.Instance).to.equal(undefined);
      expect(request.IsConversionRequest).to.equal(true);
      expect(request.Package2Id).to.equal('0Ho3i000000Gmj6CAC');
      expect(request.CalculateCodeCoverage).to.equal(false);
      // the most we can assert about VersionInfo because it is a zip file string representation, which changes with time
      expect(typeof request.VersionInfo).to.equal('string');
    });

    for (const [configValue, expectedValue] of [
      ['true', true],
      ['false', false],
    ]) {
      it(`should honor the configured record type capitalization setting when set to ${configValue}`, async () => {
        const warningSpy = $$.SANDBOX.spy(Lifecycle.prototype, 'emitWarning');
        const extractSpy = $$.SANDBOX.spy(ScratchOrgSettingsGenerator.prototype, 'extract');
        const configAggregatorCreateStub = $$.SANDBOX.stub(ConfigAggregator, 'create').resolves({
          getInfo: () => ({ value: configValue }),
        } as unknown as ConfigAggregator);
        const scratchDefPath = path.join(os.tmpdir(), `scratch-${configValue}.json`);
        await fs.promises.writeFile(scratchDefPath, '{}');

        await createPackageVersionCreateRequest(
          { definitionfile: scratchDefPath },
          '0Ho3i000000Gmj6CAC',
          '54.0',
          undefined
        );

        expect(warningSpy.called).to.equal(false);
        expect((extractSpy.firstCall.thisValue as { capitalizeRecordTypes: boolean }).capitalizeRecordTypes).to.equal(
          expectedValue
        );
        expect(configAggregatorCreateStub.calledWith({ projectPath: undefined })).to.equal(true);
      });
    }

    it('should return a valid request including seed metadata', async () => {
      $$.inProject(true);
      const hasSeedMdSpy = $$.SANDBOX.spy(MetadataResolver.prototype, 'resolveMetadata');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $$.SANDBOX.stub(MetadataResolver.prototype, 'generateMDFolderForArtifact' as any).resolves();
      $$.SANDBOX.stub(fs, 'existsSync').returns(true);

      const request = await createPackageVersionCreateRequest(
        { installationkey: '123', buildinstance: 'myInstance', seedmetadata: 'seed', codecoverage: false },
        '0Ho3i000000Gmj6CAC',
        '54.0',
        undefined
      );
      expect(request).to.have.all.keys(
        'CalculateCodeCoverage',
        'InstallKey',
        'Instance',
        'IsConversionRequest',
        'Package2Id',
        'VersionInfo'
      );
      expect(request.InstallKey).to.equal('123');
      expect(request.Instance).to.equal('myInstance');
      expect(request.IsConversionRequest).to.equal(true);
      expect(request.Package2Id).to.equal('0Ho3i000000Gmj6CAC');
      expect(request.CalculateCodeCoverage).to.equal(false);
      // the most we can assert about VersionInfo because it is a zip file string representation, which changes with time
      expect(typeof request.VersionInfo).to.equal('string');

      const seedMD = hasSeedMdSpy.firstCall.args[0];
      expect(seedMD).to.equal('seed');
    });

    it('should return error stating seed directory does not exist', async () => {
      $$.inProject(true);
      $$.SANDBOX.stub(fs, 'existsSync').returns(false);

      try {
        await createPackageVersionCreateRequest(
          { installationkey: '123', buildinstance: 'myInstance', seedmetadata: 'non-existent' },
          '0Ho3i000000Gmj6CAC',
          '54.0',
          undefined
        );
      } catch (e) {
        expect((e as Error).message).to.include(
          'Seed metadata directory non-existent was specified but does not exist'
        );
      }
    });

    it('should pick up unpackagedMetadata from sfdx-project.json when codecoverage is enabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          package: '0Ho3i000000Gmj6CAC',
          unpackagedMetadata: { path: 'unpackaged-md' },
        },
      ]);
      await project.getSfProjectJson().write();

      $$.SANDBOX.stub(fs, 'existsSync').returns(true);
      const resolveMetadataSpy = $$.SANDBOX.spy(MetadataResolver.prototype, 'resolveMetadata');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $$.SANDBOX.stub(MetadataResolver.prototype, 'generateMDFolderForArtifact' as any).resolves();

      await createPackageVersionCreateRequest({ codecoverage: true }, '0Ho3i000000Gmj6CAC', '60.0', project);

      // check that resolveMetadata was called with the unpackaged metadata directory
      expect(resolveMetadataSpy.calledWith('unpackaged-md')).to.be.true;
    });

    it('should NOT pick up unpackagedMetadata from sfdx-project.json when codecoverage is disabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          package: '0Ho3i000000Gmj6CAC',
          unpackagedMetadata: { path: 'unpackaged-md' },
        },
      ]);
      await project.getSfProjectJson().write();

      const resolveMetadataSpy = $$.SANDBOX.spy(MetadataResolver.prototype, 'resolveMetadata');

      await createPackageVersionCreateRequest(
        { codecoverage: false }, // disabled
        '0Ho3i000000Gmj6CAC',
        '60.0',
        project
      );

      // Verify it was NOT called for the unpackaged directory
      const unpackagedCall = resolveMetadataSpy.getCalls().find((call) => call.args[0] === 'unpackaged-md');
      expect(unpackagedCall).to.be.undefined;
    });

    it('should fail fast when unpackagedMetadata is declared without a package property and codecoverage is enabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // packageDirectories entry declares unpackagedMetadata but omits `package`
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          unpackagedMetadata: { path: 'unpackaged-md' },
        },
      ]);
      await project.getSfProjectJson().write();

      try {
        await createPackageVersionCreateRequest({ codecoverage: true }, '0Ho3i000000Gmj6CAC', '60.0', project);
        expect.fail('expected createPackageVersionCreateRequest to throw');
      } catch (e) {
        const error = e as Error & { name: string };
        expect(error.name).to.equal('MissingPackagePropertyForDirectoryError');
        expect(error.message).to.include('unpackagedMetadata');
      }
    });

    it('should fail fast when apexTestAccess is declared without a package property and codecoverage is enabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // packageDirectories entry declares apexTestAccess but omits `package`
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          apexTestAccess: {
            permissionSets: ['Test_Permission_Set'],
            permissionSetLicenses: ['TestPsl'],
          },
        },
      ]);
      await project.getSfProjectJson().write();

      try {
        await createPackageVersionCreateRequest({ codecoverage: true }, '0Ho3i000000Gmj6CAC', '60.0', project);
        expect.fail('expected createPackageVersionCreateRequest to throw');
      } catch (e) {
        const error = e as Error & { name: string };
        expect(error.name).to.equal('MissingPackagePropertyForDirectoryError');
        expect(error.message).to.include('apexTestAccess');
      }
    });

    it('should fail fast when the package property has no matching packageAliases entry and codecoverage is enabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // package is declared but its alias is absent from packageAliases, so it can't be resolved
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          package: 'UnknownPackageAlias',
          unpackagedMetadata: { path: 'unpackaged-md' },
        },
      ]);
      await project.getSfProjectJson().write();

      try {
        await createPackageVersionCreateRequest({ codecoverage: true }, '0Ho3i000000Gmj6CAC', '60.0', project);
        expect.fail('expected createPackageVersionCreateRequest to throw');
      } catch (e) {
        const error = e as Error & { name: string };
        expect(error.name).to.equal('UnresolvedPackageAliasForDirectoryError');
        expect(error.message).to.include('UnknownPackageAlias');
        expect(error.message).to.include('unpackagedMetadata');
      }
    });

    it('should NOT fail fast when a property is declared without a package property but codecoverage is disabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          unpackagedMetadata: { path: 'unpackaged-md' },
        },
      ]);
      await project.getSfProjectJson().write();

      // codecoverage disabled: these properties are never consumed, so no error is raised
      const request = await createPackageVersionCreateRequest(
        { codecoverage: false },
        '0Ho3i000000Gmj6CAC',
        '60.0',
        project
      );
      expect(request.Package2Id).to.equal('0Ho3i000000Gmj6CAC');
    });

    it('should NOT fail fast for a plain source directory without these properties or a package property', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // Ordinary source directory: no package, no unpackagedMetadata/apexTestAccess — must not trip the guard
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
        },
      ]);
      await project.getSfProjectJson().write();

      const request = await createPackageVersionCreateRequest(
        { codecoverage: true },
        '0Ho3i000000Gmj6CAC',
        '60.0',
        project
      );
      expect(request.Package2Id).to.equal('0Ho3i000000Gmj6CAC');
    });

    it('should set apexTestAccess permissions in package2descriptor.json when codecoverage is enabled', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      // Create the force-app directory that's referenced in sfdx-project.json
      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // Set up sfdx-project.json with packageDirectory containing apexTestAccess
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          package: '0Ho3i000000Gmj6CAC',
          apexTestAccess: {
            permissionSets: ['Test_Permission_Set', 'Another_Test_PermSet'],
            permissionSetLicenses: ['TestPsl', 'AnotherTestPsl'],
          },
        },
      ]);
      await project.getSfProjectJson().write();

      // Definition file is for scratch org settings only (no apexTestAccess)
      const definitionFile = {
        orgName: 'test org name',
        edition: 'Developer',
      };
      const packageVersTmpRoot = path.join(os.tmpdir(), 'config-apex-test-access');
      await fs.promises.mkdir(packageVersTmpRoot, { recursive: true });
      const scratchDefPath = path.join(packageVersTmpRoot, 'scratch-with-apex-test-access.json');
      await fs.promises.writeFile(scratchDefPath, JSON.stringify(definitionFile, undefined, 2));

      // Create a spy to capture what's written to package2-descriptor.json
      const writeFileSpy = $$.SANDBOX.spy(fs.promises, 'writeFile');

      const request = await createPackageVersionCreateRequest(
        { installationkey: '123', definitionfile: scratchDefPath, buildinstance: 'myInstance', codecoverage: true },
        '0Ho3i000000Gmj6CAC',
        '54.0',
        project
      );

      expect(request).to.have.all.keys(
        'CalculateCodeCoverage',
        'InstallKey',
        'Instance',
        'IsConversionRequest',
        'Package2Id',
        'VersionInfo'
      );
      expect(request.CalculateCodeCoverage).to.equal(true);

      // Get the contents of package2-descriptor.json
      const package2DescriptorJson = writeFileSpy.secondCall.args[1];

      // Verify package2-descriptor.json contains the transformed permission sets
      expect(package2DescriptorJson).to.not.be.undefined;
      expect(package2DescriptorJson).to.have.string('permissionSetNames');
      expect(package2DescriptorJson).to.have.string('permissionSetLicenseDeveloperNames');
      expect(package2DescriptorJson).to.have.string('Test_Permission_Set');
      expect(package2DescriptorJson).to.have.string('Another_Test_PermSet');
      expect(package2DescriptorJson).to.have.string('TestPsl');
      expect(package2DescriptorJson).to.have.string('AnotherTestPsl');
      // apexTestAccess should be removed from the descriptor
      expect(package2DescriptorJson).to.not.have.string('apexTestAccess');
    });

    describe('definitionFileProvided in package2-descriptor.json', () => {
      const descriptorFromSpy = (spy: sinon.SinonSpy): Record<string, unknown> => {
        const call = spy.getCalls().find((c) => String(c.args[0]).includes('package2-descriptor.json'));
        expect(call).to.not.be.undefined;
        return JSON.parse(String(call?.args[1])) as Record<string, unknown>;
      };

      it('is true and copies the definition file into the zip when a definition file is used', async () => {
        $$.inProject(true);
        const dir = path.join(os.tmpdir(), 'config-def-provided');
        await fs.promises.mkdir(dir, { recursive: true });
        const scratchDefPath = path.join(dir, 'scratch.json');
        await fs.promises.writeFile(scratchDefPath, JSON.stringify({ orgName: 'test org', edition: 'Developer' }));
        const writeFileSpy = $$.SANDBOX.spy(fs.promises, 'writeFile');
        const copyFileSpy = $$.SANDBOX.spy(fs.promises, 'copyFile');

        await createPackageVersionCreateRequest(
          { definitionfile: scratchDefPath },
          '0Ho3i000000Gmj6CAC',
          '54.0',
          undefined
        );

        expect(descriptorFromSpy(writeFileSpy).definitionFileProvided).to.equal(true);
        const copied = copyFileSpy.getCalls().find((c) => String(c.args[1]).endsWith('scratch-org-definition.json'));
        expect(copied?.args[0]).to.equal(scratchDefPath);
      });

      it('is false and copies no definition file when none is used', async () => {
        $$.inProject(true);
        const writeFileSpy = $$.SANDBOX.spy(fs.promises, 'writeFile');
        const copyFileSpy = $$.SANDBOX.spy(fs.promises, 'copyFile');

        await createPackageVersionCreateRequest({}, '0Ho3i000000Gmj6CAC', '54.0', undefined);

        expect(descriptorFromSpy(writeFileSpy).definitionFileProvided).to.equal(false);
        expect(copyFileSpy.getCalls().some((c) => String(c.args[1]).endsWith('scratch-org-definition.json'))).to.equal(
          false
        );
      });
    });

    it('should use seedMetadata from project configuration when CLI option not provided', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      // Create the force-app directory that's referenced in sfdx-project.json
      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // Set up sfdx-project.json with packageDirectory containing seedMetadata
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          package: '0Ho3i000000Gmj6CAC',
          seedMetadata: {
            path: 'seed',
          },
        },
      ]);
      await project.getSfProjectJson().write();

      // Spy on resolveMetadata to verify it's called with the project config path
      const hasSeedMdSpy = $$.SANDBOX.spy(MetadataResolver.prototype, 'resolveMetadata');
      // Spy on zipDir to verify seedMetadata zip is created
      const zipDirSpy = $$.SANDBOX.spy(pkgUtils, 'zipDir');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $$.SANDBOX.stub(MetadataResolver.prototype, 'generateMDFolderForArtifact' as any).resolves();
      $$.SANDBOX.stub(fs, 'existsSync').returns(true);

      // Create a spy to capture what's written to package2-descriptor.json
      const writeFileSpy = $$.SANDBOX.spy(fs.promises, 'writeFile');

      const request = await createPackageVersionCreateRequest(
        {
          installationkey: '123',
          buildinstance: 'myInstance',
          seedmetadata: undefined, // No CLI option
          codecoverage: false,
        },
        '0Ho3i000000Gmj6CAC',
        '54.0',
        project
      );

      expect(request).to.have.all.keys(
        'CalculateCodeCoverage',
        'InstallKey',
        'Instance',
        'IsConversionRequest',
        'Package2Id',
        'VersionInfo'
      );

      // Verify resolveMetadata was called with the project config path

      const seedMD = hasSeedMdSpy.firstCall.args[0];
      expect(seedMD).to.equal('seed');

      // Verify seedMetadata zip file was created in the correct directory (package-version-info)
      const zipDirCalls = zipDirSpy.getCalls();
      const seedMetadataZipCall = zipDirCalls.find((call) => {
        const zipPath = call.args[1];
        return typeof zipPath === 'string' && zipPath.includes('seed-metadata-package.zip');
      });
      expect(seedMetadataZipCall).to.not.be.undefined;
      // Verify the zip file is in the package-version-info directory (packageVersBlobDirectory)
      const seedMetadataZipPath = seedMetadataZipCall?.args[1] as string;
      expect(seedMetadataZipPath).to.include('package-version-info');
      expect(seedMetadataZipPath).to.include('seed-metadata-package.zip');
      expect(path.dirname(seedMetadataZipPath)).to.include('package-version-info');

      // Verify seedMetadata is NOT in the package2-descriptor.json (it's client-only)
      const descriptorWriteCall = writeFileSpy.getCalls().find((call) => {
        const filePath = call.args[0];
        return typeof filePath === 'string' && filePath.includes('package2-descriptor.json');
      });
      expect(descriptorWriteCall).to.not.be.undefined;

      const descriptorContent = descriptorWriteCall?.args[1];
      expect(descriptorContent).to.not.have.string('seedMetadata');
    });

    it('should prioritize CLI seedMetadata over project configuration', async () => {
      $$.inProject(true);
      const project = SfProject.getInstance();

      // Create the force-app directory that's referenced in sfdx-project.json
      await fs.promises.mkdir(path.join(project.getPath(), 'force-app'), { recursive: true });

      // Set up sfdx-project.json with packageDirectory containing seedMetadata
      project.getSfProjectJson().set('packageDirectories', [
        {
          path: 'force-app',
          package: '0Ho3i000000Gmj6CAC',
          seedMetadata: {
            path: 'seed',
          },
        },
      ]);
      await project.getSfProjectJson().write();

      // Spy on resolveMetadata to verify it's called with the CLI path (priority)
      const hasSeedMdSpy = $$.SANDBOX.spy(MetadataResolver.prototype, 'resolveMetadata');
      // Spy on zipDir to verify seedMetadata zip is created
      const zipDirSpy = $$.SANDBOX.spy(pkgUtils, 'zipDir');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $$.SANDBOX.stub(MetadataResolver.prototype, 'generateMDFolderForArtifact' as any).resolves();
      $$.SANDBOX.stub(fs, 'existsSync').returns(true);

      // Create a spy to capture what's written to package2-descriptor.json
      const writeFileSpy = $$.SANDBOX.spy(fs.promises, 'writeFile');

      const request = await createPackageVersionCreateRequest(
        {
          installationkey: '123',
          buildinstance: 'myInstance',
          seedmetadata: 'seed-cli', // CLI option should take precedence
          codecoverage: false,
        },
        '0Ho3i000000Gmj6CAC',
        '54.0',
        project
      );

      expect(request).to.have.all.keys(
        'CalculateCodeCoverage',
        'InstallKey',
        'Instance',
        'IsConversionRequest',
        'Package2Id',
        'VersionInfo'
      );

      // Verify resolveMetadata was called with the CLI path, not the project config path

      const seedMD = hasSeedMdSpy.firstCall.args[0];
      expect(seedMD).to.equal('seed-cli');
      expect(seedMD).to.not.equal('seed');

      // Verify seedMetadata zip file was created with CLI path in the correct directory
      const zipDirCalls = zipDirSpy.getCalls();
      const seedMetadataZipCall = zipDirCalls.find((call) => {
        const zipPath = call.args[1];
        return typeof zipPath === 'string' && zipPath.includes('seed-metadata-package.zip');
      });
      expect(seedMetadataZipCall).to.not.be.undefined;
      // Verify the zip file is in the package-version-info directory (packageVersBlobDirectory)
      const seedMetadataZipPath = seedMetadataZipCall?.args[1] as string;
      expect(seedMetadataZipPath).to.include('package-version-info');
      expect(seedMetadataZipPath).to.include('seed-metadata-package.zip');
      expect(path.dirname(seedMetadataZipPath)).to.include('package-version-info');

      // Verify seedMetadata is NOT in the package2-descriptor.json (it's client-only)
      const descriptorWriteCall = writeFileSpy.getCalls().find((call) => {
        const filePath = call.args[0];
        return typeof filePath === 'string' && filePath.includes('package2-descriptor.json');
      });
      expect(descriptorWriteCall).to.not.be.undefined;

      const descriptorContent = descriptorWriteCall?.args[1];
      expect(descriptorContent).to.not.have.string('seedMetadata');
    });
  });

  describe('findOrCreatePackage2', () => {
    it('will error when more than one Package2 found', async () => {
      const conn = {
        tooling: {
          query: () => ({ records: [{ Id: '0Ho3i000000Gmj6YYY' }, { Id: '0Ho3i000000Gmj6XXX' }] }),
        },
      } as unknown as Connection;
      try {
        await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
      } catch (e) {
        expect((e as Error).message).to.include(
          'Only one package in a Dev Hub is allowed per converted from first-generation package, but the following were found:'
        );
        expect((e as Error).message).to.include('0Ho3i000000Gmj6YYY, 0Ho3i000000Gmj6XXX');
      }
    });

    it('will return the ID when one is found', async () => {
      const conn = {
        tooling: {
          query: () => ({ records: [{ Id: '0Ho3i000000Gmj6YYY' }] }),
        },
      } as unknown as Connection;

      const result = await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
      expect(result).to.equal('0Ho3i000000Gmj6YYY');
    });

    it('will create the Package2', async () => {
      const conn = await testOrg.getConnection();

      $$.SANDBOX.stub(conn.tooling, 'query')
        .onFirstCall()
        // @ts-ignore
        .resolves({ records: [] })
        .onSecondCall()
        // @ts-ignore
        .resolves({ records: [{ Id: '0Ho3i000000Gmj6YYY' }] });

      $$.SANDBOX.stub(conn.tooling, 'create').resolves({ errors: [], success: true, id: '0Ho3i000000Gmj6YYY' });

      const result = await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
      expect(result).to.equal('0Ho3i000000Gmj6YYY');
    });

    it('will fail to create the Package2', async () => {
      const conn = await testOrg.getConnection();

      $$.SANDBOX.stub(conn.tooling, 'query')
        .onFirstCall()
        // @ts-ignore
        .resolves({ records: [] })
        .onSecondCall()
        // @ts-ignore
        .resolves({ records: [{ Id: '0Ho3i000000Gmj6YYY' }] });
      $$.SANDBOX.stub(conn.tooling, 'create').resolves({
        errors: [{ errorCode: 'server error', message: 'server error' }],
        success: false,
        id: undefined,
      });

      try {
        await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
      } catch (e) {
        expect((e as Error).message).to.include('An error occurred during CRUD operation create on entity Package2');
        expect((e as Error).message).to.include('Error: server error Message: server error ');
      }
    });

    it('will error when no Subscriber Package was found', async () => {
      const conn = {
        tooling: {
          query: () => ({ records: [] }),
        },
      } as unknown as Connection;

      try {
        await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
      } catch (e) {
        expect((e as Error).message).to.include('No subscriber package was found for seed id: 0Ho3i000000Gmj6CAC');
      }
    });

    it('will throw an actionable error when the Dev Hub does not have 2GP enabled', async () => {
      const notSupported = new Error(
        "sObject type 'Package2' is not supported. If you are attempting to use a custom object, be sure to append the '__c' after the entity name. Please reference your WSDL or the describe call for the appropriate names."
      );
      notSupported.name = 'INVALID_TYPE';
      const conn = {
        tooling: {
          query: () => {
            throw notSupported;
          },
        },
      } as unknown as Connection;

      try {
        await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
        expect.fail('should have thrown');
      } catch (e) {
        expect((e as Error).message).to.equal(
          "Can't convert package. The Dev Hub you specified doesn't have the Second-Generation Managed Packages setting enabled. Enable this setting on your Dev Hub, and try again."
        );
        // the raw INVALID_TYPE text must not leak to the user
        expect((e as Error).message).to.not.include('is not supported');
        expect((e as Error).name).to.not.equal('INVALID_TYPE');
      }
    });

    it('will throw an actionable error when the Package2 create reports 2GP not supported', async () => {
      const conn = await testOrg.getConnection();

      $$.SANDBOX.stub(conn.tooling, 'query')
        .onFirstCall()
        // @ts-ignore
        .resolves({ records: [] })
        .onSecondCall()
        // @ts-ignore
        .resolves({ records: [{ Name: 'pkg', Description: 'desc', NamespacePrefix: 'ns' }] });
      $$.SANDBOX.stub(conn.tooling, 'create').resolves({
        errors: [{ errorCode: 'INVALID_TYPE', message: "sObject type 'Package2' is not supported." }],
        success: false,
        id: undefined,
      });

      try {
        await findOrCreatePackage2('0Ho3i000000Gmj6CAC', conn);
        expect.fail('should have thrown');
      } catch (e) {
        expect((e as Error).message).to.equal(
          "Can't convert package. The Dev Hub you specified doesn't have the Second-Generation Managed Packages setting enabled. Enable this setting on your Dev Hub, and try again."
        );
        expect((e as Error).message).to.not.include('is not supported');
      }
    });
  });

  it('convertPackage surfaces the actionable 2GP-not-enabled error', async () => {
    const notSupported = new Error("sObject type 'Package2' is not supported.");
    notSupported.name = 'INVALID_TYPE';
    const conn = {
      tooling: {
        query: () => {
          throw notSupported;
        },
      },
    } as unknown as Connection;

    try {
      await convertPackage('0Ho3i000000Gmj6CAC', conn, {
        buildInstance: '',
        installationKey: '',
        definitionfile: '',
        installationKeyBypass: true,
        wait: Duration.minutes(1),
      });
      expect.fail('should have thrown');
    } catch (e) {
      expect((e as Error).message).to.equal(
        "Can't convert package. The Dev Hub you specified doesn't have the Second-Generation Managed Packages setting enabled. Enable this setting on your Dev Hub, and try again."
      );
      expect((e as Error).message).to.not.include('is not supported');
    }
  });
  it('will throw correct error when create call fails', async () => {
    const conn = await testOrg.getConnection();
    // @ts-ignore
    $$.SANDBOX.stub(conn.tooling, 'query').resolves({ records: [{ Id: '0Ho3i000000Gmj6YYY' }] });

    // @ts-ignore
    $$.SANDBOX.stub(conn.tooling, 'create').resolves({ success: undefined, errors: [new Error('server error')] });
    try {
      await convertPackage('0334p000000EaIHAA0', conn, {
        buildInstance: '',
        installationKey: '',
        definitionfile: '',
        installationKeyBypass: true,
        wait: Duration.minutes(1),
      });
    } catch (e) {
      expect((e as Error).message).to.include('Failed to create request : Error: server error');
    }
  });

  it('will convert the package', async () => {
    const conn = await testOrg.getConnection();

    const successResponse = {
      Branch: 'main',
      ConvertedFromVersionId: undefined,
      CreatedBy: undefined,
      CreatedDate: '2022-09-01 00:00',
      Error: [],
      HasMetadataRemoved: null,
      Id: '0Ho3i000000Gmj6YYY',
      Package2Id: '0Ho4p0000004DdnCAE',
      Package2Name: null,
      HasPassedCodeCoverageCheck: null,
      CodeCoverage: null,
      VersionNumber: null,
      Package2VersionId: '05i4p0000004H7lAAE',
      Status: 'Success',
      SubscriberPackageVersionId: null,
      Tag: 'tag',
      TotalNumberOfMetadataFiles: null,
      TotalSizeOfMetadataFiles: null,
    };

    Lifecycle.getInstance().on(PackageEvents.convert.progress, async (data) => {
      // @ts-ignore
      expect(data).to.deep.equal({
        id: '0Ho3i000000Gmj6YYY',
        message: '',
        packageVersionCreateRequestResult: {
          Branch: undefined,
          ConvertedFromVersionId: messages.getMessage('IdUnavailableWhenInProgress'),
          CreatedBy: undefined,
          CreatedDate: 'NaN-NaN-NaN NaN:NaN',
          Error: [],
          HasMetadataRemoved: null,
          HasPassedCodeCoverageCheck: null,
          CodeCoverage: null,
          VersionNumber: null,
          Id: '0Ho3i000000Gmj6YYa',
          Package2Id: undefined,
          Package2Name: null,
          Package2VersionId: undefined,
          Status: 'inProgress',
          SubscriberPackageVersionId: null,
          Tag: undefined,
          TotalNumberOfMetadataFiles: null,
          TotalSizeOfMetadataFiles: null,
        },
        timeRemaining: {
          quantity: 2,
          unit: 2,
        },
      });
    });
    Lifecycle.getInstance().on(PackageEvents.convert.success, async (data) => {
      expect(data).to.deep.equal({
        id: '0Ho3i000000Gmj6YYY',
        packageVersionCreateRequestResult: successResponse,
        projectUpdated: false,
      });
    });
    $$.SANDBOX.stub(conn.tooling, 'query')
      .onFirstCall()
      // @ts-expect-error: argument not assignable to parameter
      .resolves({ records: [{ Id: '0Ho3i000000Gmj6Yaa' }] })
      .onSecondCall()
      // @ts-expect-error: argument not assignable to parameter
      .resolves({ records: [{ Id: '0Ho3i000000Gmj6YYa', Status: 'inProgress' }] })
      .onThirdCall()
      // @ts-expect-error: argument not assignable to parameter
      .resolves({
        records: [successResponse],
      });

    $$.SANDBOX.stub(conn.tooling, 'create').resolves({ success: true, errors: [], id: '0Ho3i000000Gmj6YYY' });

    const result = await convertPackage('0334p000000EaIHAA0', conn, {
      buildInstance: '',
      installationKey: '',
      definitionfile: '',
      installationKeyBypass: true,
      wait: Duration.minutes(1),
      frequency: Duration.seconds(1),
    });

    expect(result).to.deep.equal(successResponse);
  });

  it('will convert the package and handle error on reporting', async () => {
    const conn = await testOrg.getConnection();

    Lifecycle.getInstance().on(PackageEvents.convert.error, async (data: { id: string; status: string }) => {
      expect(data.id).to.equal('0Ho3i000000Gmj6YYY');
      expect(data.status).to.include('Multiple errors occurred:');
      expect(data.status).to.include('(1) Server polling error 1');
      expect(data.status).to.include('(2) server error 2');
    });
    $$.SANDBOX.stub(conn.tooling, 'query')
      .onFirstCall()
      // @ts-ignore
      .resolves({ records: [{ Id: '0Ho3i000000Gmj6Yaa' }] })
      .onSecondCall()
      // @ts-ignore
      .resolves({ records: [{ Id: '0Ho3i000000Gmj6YYa', Status: 'Error' }] })
      .onThirdCall()
      // @ts-ignore
      .resolves({ records: [{ Message: 'Server polling error 1' }, { Message: 'server error 2' }] });

    $$.SANDBOX.stub(conn.tooling, 'create').resolves({ success: true, errors: [], id: '0Ho3i000000Gmj6YYY' });

    try {
      await convertPackage('0334p000000EaIHAA0', conn, {
        buildInstance: '',
        installationKey: '',
        definitionfile: '',
        installationKeyBypass: true,
        wait: Duration.minutes(1),
      });
    } catch (e) {
      const message = (e as Error).message;
      expect(message).to.include('Multiple errors occurred:');
      expect(message).to.include('(1) Server polling error 1');
      expect(message).to.include('(2) server error 2');
    }
  });
});
